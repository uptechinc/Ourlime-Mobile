import { expect, test } from 'bun:test';
import { mergeStarred } from './starredMessages.ts';

const message = (id, time, extra = {}) => ({ id, senderId: 'a', receiverId: 'b', message: id, timestamp: { toMillis: () => time }, ...extra });
const starredIds = new Set(['old', 'new', 'gone', 'hidden', 'cleared']);

test('older starred messages join the loaded ones, without deleted or cleared ones', () => {
  const found = [message('old', 50), message('gone', 60, { isDeletedForEveryone: true }), message('hidden', 60, { deletedFor: ['me'] }), message('cleared', 5)];
  const messages = [message('new', 100), message('plain', 90)];
  const ids = (clearedAt) => mergeStarred({ found, messages, starredIds, viewerId: 'me', clearedAt }).map(({ id }) => id);
  expect(ids(10)).toEqual(['old', 'new']);
  expect(ids(null)).toEqual(['new']);
});
