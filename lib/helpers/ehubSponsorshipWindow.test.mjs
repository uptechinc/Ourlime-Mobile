import { describe, expect, test } from 'bun:test';

const { getSponsorshipWindowProblem, readSponsorshipDays, readStorefrontId, toSponsorshipWindow } = await import('./ehubSponsorshipWindow.ts');

describe('ehubSponsorshipWindow', () => {
  test('covers the whole last day in Trinidad time', () => {
    expect(toSponsorshipWindow(new Date(2027, 0, 30), new Date(2027, 0, 31))).toEqual({ startsAt: '2027-01-30T00:00:00-04:00', endsAt: '2027-02-01T00:00:00-04:00' });
  });
  test('allows one day and 90 days, not 91', () => {
    const first = new Date(2027, 0, 1);
    expect(getSponsorshipWindowProblem(first, first)).toBe('');
    expect(getSponsorshipWindowProblem(first, new Date(2027, 2, 31))).toBe('');
    expect(getSponsorshipWindowProblem(first, new Date(2027, 3, 1))).toContain('90 days');
    expect(getSponsorshipWindowProblem(first, new Date(2026, 11, 31))).not.toBe('');
    expect(getSponsorshipWindowProblem(first, null)).not.toBe('');
  });
  test('a saved window reads back as the same days, and an ended one as none', () => {
    const saved = toSponsorshipWindow(new Date(2027, 0, 30), new Date(2027, 1, 2));
    expect(readSponsorshipDays(saved.startsAt, saved.endsAt, new Date('2027-01-31T12:00:00Z'))).toEqual({ firstDay: new Date(2027, 0, 30), lastDay: new Date(2027, 1, 2) });
    expect(readSponsorshipDays(saved.startsAt, saved.endsAt, new Date('2027-02-04T12:00:00Z'))).toBeNull();
    expect(readSponsorshipDays(null, null)).toBeNull();
  });
  test('reads an ID or a pasted link', () => {
    expect(readStorefrontId(' abc123 ')).toBe('abc123');
    expect(readStorefrontId('https://example.com/ehub/providers/abc123/?from=x')).toBe('abc123');
  });
});
