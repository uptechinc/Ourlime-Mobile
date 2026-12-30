import { expect, test } from 'bun:test';
const { nextFeedVideoStep } = await import('./feedVideoWatch.ts');

test('a stuck feed video first gets a bigger buffer, then fails', () => {
  expect(nextFeedVideoStep(3500, true)).toBe('wait');
  expect(nextFeedVideoStep(4000, true)).toBe('relaxBuffer');
  expect(nextFeedVideoStep(4500, false)).toBe('wait');
  expect(nextFeedVideoStep(20000, false)).toBe('fail');
});
