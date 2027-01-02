import { expect, test } from 'bun:test';
import { isCountedLimeComment, isCountedLimeReply } from './limeCommentCounts.ts';

test('a Lime comment from an older app version was not counted', () => {
  expect(isCountedLimeComment({ content: 'Nice' })).toBe(false);
  expect(isCountedLimeComment({})).toBe(true);
  expect(isCountedLimeComment({ contentType: 'reel', content: 'Edited in the app' })).toBe(true);
});

test('a reply counts only under a comment that counts', () => {
  expect(isCountedLimeReply({ contentType: 'reel' }, {})).toBe(true);
  expect(isCountedLimeReply({}, {})).toBe(true);
  expect(isCountedLimeReply({}, { content: 'from an older app' })).toBe(false);
  expect(isCountedLimeReply({ content: 'Nice' }, {})).toBe(false);
});
