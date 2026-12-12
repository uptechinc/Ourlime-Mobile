import { describe, expect, test } from 'bun:test';

const { decideEHubListingReview, findEHubRegulatedCategory, isEHubRegulatedCategory } = await import('./ehubRegulatedCategories.ts');
const { canEHubStoreRole, getEHubStoreAllowedActions, readEHubStoreMemberRole } = await import('./ehubStoreRoles.ts');
const {
  EHUB_DEFAULT_TIME_ZONE, getEHubTimeZoneLabel, getEHubZonedInstant, getEHubZonedParts, readEHubBufferMinutes, readEHubTimeZone,
} = await import('./ehubTimeZone.ts');
const { formatEHubAppointment, proposedTimeFits } = await import('./eHubAppointmentDisplay.ts');
const { readEHubEventId } = await import('./ehubEventLink.ts');

describe('regulated categories (copy of shared/ehubRegulatedCategories.ts)', () => {
  test('matches whole words only', () => {
    expect(findEHubRegulatedCategory('Wine & Spirits')?.key).toBe('alcohol-tobacco');
    expect(findEHubRegulatedCategory('Pharmacy')?.key).toBe('medicines');
    expect(isEHubRegulatedCategory('Hand-made crafts')).toBe(false);
    expect(isEHubRegulatedCategory('Pepper sauce')).toBe(false);
    expect(isEHubRegulatedCategory('')).toBe(false);
  });

  test('regulated listings wait for review; approvals hold for the same group', () => {
    const pick = ({ publicationState, review }) => ({ publicationState, review });
    expect(pick(decideEHubListingReview({ category: 'Crafts', requestedState: 'published' }))).toEqual({ publicationState: 'published', review: 'clear' });
    expect(pick(decideEHubListingReview({ category: 'Rum', requestedState: 'published' }))).toEqual({ publicationState: 'hidden', review: 'pending' });
    expect(pick(decideEHubListingReview({ category: 'Rum', requestedState: 'published', existingStatus: 'approved', existingCategoryKey: 'alcohol-tobacco' })))
      .toEqual({ publicationState: 'published', review: 'keep' });
    expect(pick(decideEHubListingReview({ category: 'Knives', requestedState: 'published', existingStatus: 'approved', existingCategoryKey: 'alcohol-tobacco' })))
      .toEqual({ publicationState: 'hidden', review: 'pending' });
  });
});

describe('store role matrix (copy of shared/ehubStoreRoles.ts)', () => {
  test('owner does everything; staff never publishes; grants gate members', () => {
    expect(getEHubStoreAllowedActions('owner')).toContain('store.status');
    expect(canEHubStoreRole('staff', 'listing.publish')).toBe(false);
    expect(canEHubStoreRole('staff', 'listing.edit')).toBe(true);
    expect(canEHubStoreRole('staff', 'listing.delete', ['listing.delete'])).toBe(false);
    expect(canEHubStoreRole('manager', 'listing.delete')).toBe(false);
    expect(canEHubStoreRole('manager', 'listing.delete', ['listing.delete'])).toBe(true);
    expect(canEHubStoreRole('manager', 'store.team')).toBe(false);
  });

  test('records made before roles read as managers', () => {
    expect(readEHubStoreMemberRole(undefined)).toBe('manager');
    expect(readEHubStoreMemberRole('staff')).toBe('staff');
    expect(readEHubStoreMemberRole('owner')).toBe('manager');
  });
});

describe('provider time zones and buffers (copy of shared/ehubTimeZone.ts)', () => {
  test('Trinidad and Tobago is the default and matches the old fixed UTC-04:00 clock', () => {
    const startsAt = getEHubZonedInstant('2026-12-14', '09:30', EHUB_DEFAULT_TIME_ZONE);
    expect(startsAt).toBe(Date.parse('2026-12-14T09:30:00-04:00'));
    expect(getEHubZonedParts(startsAt, EHUB_DEFAULT_TIME_ZONE)).toEqual({ date: '2026-12-14', weekday: 1, minutes: 570 });
  });

  test('other zones follow daylight saving; a skipped time does not exist', () => {
    expect(getEHubZonedInstant('2026-07-01', '10:00', 'Europe/London')).toBe(Date.parse('2026-07-01T10:00:00+01:00'));
    expect(getEHubZonedInstant('2026-03-08', '02:30', 'America/New_York')).toBeNull();
    expect(getEHubZonedInstant('2026-13-01', '10:00', EHUB_DEFAULT_TIME_ZONE)).toBeNull();
  });

  test('unknown zones and buffers fall back safely', () => {
    expect(readEHubTimeZone('Not/AZone')).toBeNull();
    expect(readEHubTimeZone('America/Barbados')).toBe('America/Barbados');
    expect(readEHubBufferMinutes(30)).toBe(30);
    expect(readEHubBufferMinutes(45)).toBe(0);
    expect(readEHubBufferMinutes('60')).toBe(0);
    expect(getEHubTimeZoneLabel(undefined)).toBe('Trinidad and Tobago (AST)');
  });

  test('a proposal is checked against hours in the provider time zone', () => {
    const hours = [{ weekday: 1, start: 18, end: 34 }]; // Monday 09:00–17:00
    const london = { startsAt: Date.parse('2026-07-06T09:00:00+01:00'), duration: 60 };
    expect(proposedTimeFits(london, hours, [], [], 'Europe/London')).toBe(true);
    // The same instant read in Trinidad and Tobago time is 04:00, outside the hours.
    expect(proposedTimeFits(london, hours, [], [], EHUB_DEFAULT_TIME_ZONE)).toBe(false);
    expect(formatEHubAppointment(london.startsAt, 60, 'Europe/London')).toContain('United Kingdom time');
    expect(formatEHubAppointment(london.startsAt, 60)).toContain('Trinidad and Tobago time');
  });
});

describe('appointment event links', () => {
  test('reads an event id from a pasted link or an id', () => {
    expect(readEHubEventId('https://ourlime.com/events/abc_123?x=1')).toBe('abc_123');
    expect(readEHubEventId(' abc-9 ')).toBe('abc-9');
    expect(readEHubEventId('not an id')).toBe('');
  });
});
