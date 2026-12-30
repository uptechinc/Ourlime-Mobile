import { describe, expect, test } from 'bun:test';
const { isTooYoungForRegular, readAccountMode, STUDENT_LEVELS } = await import('./accountMode.ts');

const TODAY = new Date('2026-12-20T12:00:00.000Z');

describe('accountMode', () => {
  test('reads the two modes and leaves staff values alone', () => {
    expect(readAccountMode('student')).toBe('student');
    expect(readAccountMode('')).toBe('regular');
    expect(readAccountMode(undefined)).toBe('regular');
    expect(readAccountMode('admin')).toBeNull();
  });
  test('Regular opens on the 16th birthday', () => {
    expect(isTooYoungForRegular('2010-12-21', TODAY)).toBe(true);
    expect(isTooYoungForRegular('2010-12-20', TODAY)).toBe(false);
    expect(isTooYoungForRegular('1990-01-15', TODAY)).toBe(false);
    expect(isTooYoungForRegular('', TODAY)).toBe(false);
  });
  test('offers a study level for everyone', () => {
    expect(STUDENT_LEVELS).toContain('Other Student');
  });
});
