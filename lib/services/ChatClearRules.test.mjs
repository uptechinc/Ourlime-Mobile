import { describe, expect, test } from 'bun:test';
import { Timestamp } from 'firebase/firestore';
import { chatClearTime, hasSeenWholeChat, newestTime } from './ChatClearRules.ts';

const NOW = 1_800_000_000_000;
const at = (offset) => Timestamp.fromMillis(NOW + offset);

describe('chatClearTime', () => {
  test('uses the newest message, not the phone clock, so later messages stay visible', () => {
    expect(chatClearTime(at(-5_000), NOW).toMillis()).toBe(NOW - 5_000);
    // This phone's clock is ten minutes ahead or half a minute behind: the result is the same.
    expect(chatClearTime(at(-5_000), NOW + 600_000).toMillis()).toBe(NOW - 5_000);
    expect(chatClearTime(at(-5_000), NOW - 30_000).toMillis()).toBe(NOW - 5_000);
  });

  test('covers a message saved with a fraction of a millisecond', () => {
    const message = new Timestamp(1_800_000_000, 123_456_000);
    expect(chatClearTime(message, NOW + 500).toMillis()).toBe(NOW + 124);
  });

  test('a message dated far in the future does not hide the ones sent after the delete', () => {
    expect(chatClearTime(at(30 * 60_000), NOW).toMillis()).toBe(NOW);
  });

  test('has nothing to hide in an empty chat', () => {
    expect(chatClearTime(null, NOW)).toBeNull();
    expect(newestTime([])).toBeNull();
  });
});

test('newestTime finds the newest time in any order', () => {
  expect(newestTime([at(1), at(9), at(4)]).toMillis()).toBe(NOW + 9);
});

test('hasSeenWholeChat is true only for the message that was saved last', () => {
  expect(hasSeenWholeChat(at(-600_000), at(-600_000))).toBe(true);
  expect(hasSeenWholeChat(at(-600_000), at(-5_000))).toBe(false);
  expect(hasSeenWholeChat(at(-5_000), undefined)).toBe(false);
});
