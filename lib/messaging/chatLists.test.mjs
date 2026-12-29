import { describe, expect, test } from 'bun:test';
import { chatListNameProblem, chatsInList, hasUnloadedPeople, orderChatLists } from './chatLists';

const list = (id, changes = {}) => ({ id, name: id, chatIds: [], createdAt: 1, ...changes });
const person = (uid, changes = {}) => ({ kind: 'person', key: `person:${uid}`, person: { uid }, activityAt: 1, isPinned: false, isArchived: false, ...changes });
const group = (chatId, changes = {}) => ({ kind: 'community', key: `community:${chatId}`, chat: { chatId }, activityAt: 1, isPinned: false, isArchived: false, ...changes });

describe('chat lists', () => {
  test('Favorites is always there and first, then the oldest list', () => {
    expect(orderChatLists([]).map((entry) => entry.name)).toEqual(['Favorites']);
    expect(orderChatLists([list('work', { createdAt: 9 }), list('favorites', { createdAt: 20 }), list('family', { createdAt: 3 })]).map((entry) => entry.id)).toEqual(['favorites', 'family', 'work']);
  });

  test('a list holds groups and people, pinned first, without archived chats', () => {
    const items = [person('ann'), group('g1', { activityAt: 5, isArchived: true }), group('g2', { isPinned: true }), person('ben')];
    expect(chatsInList(items, list('work', { chatIds: ['ann', 'g1', 'g2', 'gone'] })).map((item) => item.key)).toEqual(['community:g2', 'person:ann']);
  });

  test('says when a 1:1 chat of the list is not loaded yet; a group that was left does not count', () => {
    const left = '3f2b8c1e-0a4d-4c6e-9b1f-2d7a5e8c9b01';
    expect(hasUnloadedPeople([person('ann')], list('work', { chatIds: ['ann', left] }))).toBe(false);
    expect(hasUnloadedPeople([person('ann')], list('work', { chatIds: ['ann', 'ben'] }))).toBe(true);
  });

  test('a name is needed and used once', () => {
    const lists = [list('a', { name: 'Work' })];
    expect(chatListNameProblem('  ', lists)).toBe('Enter a name.');
    expect(chatListNameProblem(' work ', lists)).toBe('You already have a list with this name.');
    expect(chatListNameProblem('work', lists, 'a')).toBeNull();
    expect(chatListNameProblem('Family', lists)).toBeNull();
  });
});
