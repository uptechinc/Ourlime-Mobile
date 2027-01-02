import { describe, expect, test } from 'bun:test';

const { resolveSuspensionEnd } = await import('./suspensionPeriod.ts');
const now = new Date('2027-01-02T10:00:00Z');

describe('resolveSuspensionEnd', () => {
  test('presets count days from now', () => {
    expect(resolveSuspensionEnd('3_days', null, now).toISOString()).toBe('2027-01-05T10:00:00.000Z');
  });
  test('a custom end must be set and in the future', () => {
    expect(resolveSuspensionEnd('custom', null, now)).toBeNull();
    expect(resolveSuspensionEnd('custom', new Date('2027-01-01T00:00:00Z'), now)).toBeNull();
    expect(resolveSuspensionEnd('custom', new Date('2027-02-01T00:00:00Z'), now).toISOString()).toBe('2027-02-01T00:00:00.000Z');
  });
});
