import { describe, expect, test } from 'bun:test';
import { countGroupReaders, hasGroupTimelineGap, isGroupMessageVisible, mergeGroupMessages, pendingGroupMessage, toggleGroupReaction, voteInGroupPoll } from '../messaging/groupTimeline.ts';
import { MUTED_ALWAYS, isMuteActive, nextMuteEnd } from '../messaging/muteState.ts';
import { similarGroupPlace } from '../messaging/groupChatText.ts';
import { describeTyping } from '../messaging/typingText.ts';
import { groupChatTime, mapGroupChat, mapGroupMessage, mapGroupSummary } from './GroupChatMapper.ts';

const message = (id, timestamp, extra = {}) => ({ id, senderId: 'a', senderName: 'Ann', senderImage: '', message: id, type: 'text', timestamp, ...extra });

describe('community chat rules on the phone', () => {
  test('stored times become milliseconds, and unreadable ones 0', () => {
    expect(groupChatTime({ seconds: 5, nanoseconds: 250_000_000 })).toBe(5250);
    expect(groupChatTime(7)).toBe(7);
    expect(groupChatTime(null)).toBe(0);
  });

  test('a gap shows when the oldest of the newest messages was not there yet', () => {
    const shown = [message('1', 1), message('2', 2), message('3', 3)];
    expect(hasGroupTimelineGap(shown, [message('2', 2), message('3', 3), message('4', 4)])).toBe(false);
    expect(hasGroupTimelineGap(shown, [message('8', 8), message('9', 9)])).toBe(true);
    expect(hasGroupTimelineGap(shown, [message('0', 0), message('1', 1), message('2', 2), message('3', 3)])).toBe(true);
    // Nothing from the server on screen yet, or nothing new.
    expect(hasGroupTimelineGap([message('mine', 5, { localState: 'pending' })], [message('8', 8)])).toBe(false);
    expect(hasGroupTimelineGap(shown, [])).toBe(false);
  });

  test('a chat with unknown settings gives no extra rights', () => {
    const chat = mapGroupChat('c1', { name: 'General', whoCanSend: 'someone', visibility: 'secret' });
    expect(chat.whoCanSend).toBe('admins');
    expect(chat.visibility).toBe('hidden');
    expect(mapGroupMessage('m1', { senderId: 'a', message: 'Hi', timestamp: { seconds: 1, nanoseconds: 0 } })).toMatchObject({ id: 'm1', type: 'text', timestamp: 1000 });
    expect(mapGroupSummary('c1', {})).toMatchObject({ chatId: 'c1', unreadCount: 0, mutedUntil: 0, role: 'member' });
  });

  test('only a group marked for everyone counts as one; older records do not', () => {
    expect(mapGroupChat('c1', { isForEveryone: true }).isForEveryone).toBe(true);
    expect(mapGroupChat('c1', {}).isForEveryone).toBe(false);
    expect(mapGroupChat('c1', { isForEveryone: 'yes' }).isForEveryone).toBe(false);
  });

  test('a shared task keeps its project, person and day', () => {
    const task = { projectId: 'p', taskId: 't', title: 'Order the soup', projectName: 'Second floor', assigneeName: 'Hannah', dueDate: '2026-12-29' };
    expect(mapGroupMessage('m1', { type: 'task', task }).task).toEqual(task);
    expect(mapGroupMessage('m1', { type: 'task', task: { projectId: 'p', taskId: 't', title: 'Order the soup' } }).task).toEqual({ projectId: 'p', taskId: 't', title: 'Order the soup' });
  });

  test('the server copy of a message is never replaced by one made on this phone', () => {
    const live = message('m1', 100);
    const merged = mergeGroupMessages([message('m2', 200), live], [message('m1', 90, { localState: 'failed' }), message('m0', 50)]);
    expect(merged.map(({ id }) => id)).toEqual(['m0', 'm1', 'm2']);
    expect(merged[1]).toBe(live);
    expect(mergeGroupMessages([message('m1', 90, { isLocalCopy: true })], [live])).toEqual([live]);
  });

  test('cleared and hidden messages are not shown', () => {
    expect(isGroupMessageVisible(message('m1', 100), 'u', 100)).toBe(false);
    expect(isGroupMessageVisible(message('m1', 101), 'u', 100)).toBe(true);
    expect(isGroupMessageVisible(message('m1', 101, { deletedFor: ['u'] }), 'u', 0)).toBe(false);
  });

  test('reactions and votes switch on and off', () => {
    expect(toggleGroupReaction({ '👍': ['a'] }, '👍', 'u')).toEqual({ '👍': ['a', 'u'] });
    expect(toggleGroupReaction({ '👍': ['u'] }, '👍', 'u')).toEqual({});
    expect(toggleGroupReaction({ a: ['u', 'ann'], b: ['u'] }, 'c', 'u')).toEqual({ a: ['ann'], c: ['u'] });
    expect(toggleGroupReaction(undefined, 'c', 'u')).toEqual({ c: ['u'] });
    const poll = { question: 'Q', options: [{ id: '1', text: 'A' }, { id: '2', text: 'B' }], allowMultiple: false, votes: { 1: ['u', 'a'] }, closed: false };
    expect(voteInGroupPoll(poll, ['2'], 'u').votes).toEqual({ 1: ['a'], 2: ['u'] });
    expect(voteInGroupPoll(poll, [], 'u').votes).toEqual({ 1: ['a'], 2: [] });
  });

  test('"Read by" leaves the sender out', () => {
    const members = [{ userId: 'a', lastReadAt: 500 }, { userId: 'b', lastReadAt: 100 }, { userId: 'c', lastReadAt: 99 }];
    expect(countGroupReaders(message('m1', 100), members)).toBe(1);
  });

  test('the copy shown at once has the kind of what is sent', () => {
    const author = { userId: 'u', name: 'Uma', profileImage: '' };
    expect(pendingGroupMessage('id', 1, author, { message: ' Hi ' })).toMatchObject({ message: 'Hi', type: 'text', localState: 'pending' });
    expect(pendingGroupMessage('id', 1, author, { message: '', poll: { question: 'Q', options: ['A', 'B'], allowMultiple: false } }).poll.options).toHaveLength(2);
  });

  test('a timed mute ends and "always" does not', () => {
    expect(isMuteActive(200, 100)).toBe(true);
    expect(isMuteActive(100, 100)).toBe(false);
    expect(isMuteActive(0, 100)).toBe(false);
    expect(isMuteActive(null, 100)).toBe(false);
    expect(isMuteActive(MUTED_ALWAYS, 100)).toBe(true);
    expect(nextMuteEnd([null, 50, 300, 200, MUTED_ALWAYS], 100)).toBe(200);
    expect(nextMuteEnd([MUTED_ALWAYS], 100)).toBeNull();
  });

  test('typing names several people', () => {
    expect(describeTyping([])).toBe('');
    expect(describeTyping(['Ann'])).toBe('Ann is typing');
    expect(describeTyping(['Ann', 'Ben', 'Cy'])).toBe('Ann, Ben and 1 other are typing');
  });
});

test('a group with the same people goes where the person may make it, and waits while that is not known', () => {
  expect(similarGroupPlace('c1', null)).toBe(null);
  expect(similarGroupPlace('c1', { canCreate: true })).toBe('community');
  expect(similarGroupPlace('c1', { canCreate: false })).toBe('standalone');
  expect(similarGroupPlace('', null)).toBe('standalone');
});
