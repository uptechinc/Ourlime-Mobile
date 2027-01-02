import { describe, expect, test } from 'bun:test';
import { buildTimelineItems, canForwardMessage, countVoters, everyoneReadUntil, nextVote, readPollDraft, replyReferenceTo, splitReaders, toForwardDraft } from './conversationRules.ts';
import { caretAfterEdit, collectMentions, findMentionQuery, insertMention, isMentionFinished, matchMembers, mentionableMembers, mentionsEveryone, splitMentions } from './mentionRules.ts';

const noon = new Date(2026, 5, 10, 12).getTime();
const minute = 60_000;
const message = (id, senderId, timestamp, extra = {}) => ({ id, senderId, senderName: senderId, senderImage: '', message: id, type: 'text', timestamp, ...extra });
const member = (userId, name, extra = {}) => ({ userId, name, userName: userId, profileImage: '', role: 'member', joinedAt: 0, lastReadAt: 0, ...extra });
const options = { viewerId: 'me', unreadFrom: null, hasOlder: false, typingUserIds: [] };

test('a hidden list of people is not given away by the @names', () => {
  const members = [member('ann', 'Ann'), member('ben', 'Ben', { role: 'admin' }), member('cy', 'Cy')];
  expect(mentionableMembers(members, true, new Set())).toEqual(members);
  expect(mentionableMembers(members, false, new Set(['cy'])).map(({ userId }) => userId)).toEqual(['ben', 'cy']);
});

describe('conversation timeline', () => {
  test('groups runs and puts a line before each day', () => {
    const items = buildTimelineItems([
      message('a', 'ann', noon - 24 * 60 * minute), message('b', 'ann', noon), message('c', 'ann', noon + minute), message('d', 'ben', noon + 2 * minute),
      message('s', '', noon + 3 * minute, { type: 'system' }), message('e', 'ben', noon + 4 * minute), message('f', 'ben', noon + 20 * minute),
    ], options);
    expect(items.map((item) => item.kind)).toEqual(['day', 'message', 'day', 'message', 'message', 'message', 'system', 'message', 'message']);
    expect(items.filter((item) => item.kind === 'message').map((item) => `${item.key}${item.isFirstOfRun ? '<' : ''}${item.isLastOfRun ? '>' : ''}`)).toEqual(['a<>', 'b<', 'c>', 'd<>', 'e<>', 'f<>']);
  });

  test('a quote says when its message was imported', () => {
    expect(replyReferenceTo(message('a', 'ann', noon, { importedBy: 'olga' }))).toEqual({ messageId: 'a', originalMessage: 'a', originalSenderId: 'ann', originalSenderName: 'ann', isImported: true });
    expect(replyReferenceTo(message('a', 'ann', noon))).not.toHaveProperty('isImported');
  });

  test('imported messages without an account are told apart by name', () => {
    const items = buildTimelineItems([message('a', '', noon, { senderName: 'Ann' }), message('b', '', noon + 1, { senderName: 'Ben' })], options);
    expect(items.filter((item) => item.isFirstOfRun)).toHaveLength(2);
  });

  test('the new line goes before the first unread message of someone else, and nowhere when that is not loaded', () => {
    const messages = [message('a', 'ann', noon), message('b', 'me', noon + 1), message('s', '', noon + 2, { type: 'system' }), message('c', 'ann', noon + 3), message('d', 'ann', noon + 4)];
    const keys = (extra) => buildTimelineItems(messages, { ...options, ...extra }).map((item) => item.key);
    expect(keys({ unreadFrom: noon })).toEqual(['day-a', 'a', 'b', 's', 'new-messages', 'c', 'd']);
    expect(keys({ unreadFrom: noon - 5, hasOlder: true })).not.toContain('new-messages');
    expect(keys({ unreadFrom: noon - 5, hasOlder: false })[1]).toBe('new-messages');
    expect(keys({ typingUserIds: ['ann'] }).at(-1)).toBe('typing');
  });

  test('polls: votes, voters and drafts', () => {
    const poll = { question: 'Q', options: [{ id: 'o1', text: 'A' }, { id: 'o2', text: 'B' }], allowMultiple: false, closed: false, votes: { o1: ['me', 'ann'], o2: [] } };
    expect(nextVote(poll, 'o2', 'me')).toEqual(['o2']);
    expect(nextVote(poll, 'o1', 'me')).toEqual([]);
    expect(nextVote({ ...poll, allowMultiple: true }, 'o2', 'me')).toEqual(['o1', 'o2']);
    expect(countVoters({ ...poll, votes: { o1: ['me', 'ann'], o2: ['me'] } })).toBe(2);
    expect(readPollDraft('Lunch?', ['Yes', ' yes '], { allowMultiple: false })).toHaveProperty('problem');
    expect(readPollDraft(' Lunch? ', ['Yes', '', 'No '], { allowMultiple: true })).toEqual({ poll: { question: 'Lunch?', options: ['Yes', 'No'], allowMultiple: true } });
  });

  test('readers: people who joined later are not waited for', () => {
    const members = [member('me', 'Me', { lastReadAt: 99 }), member('ann', 'Ann', { lastReadAt: 60 }), member('ben', 'Ben', { lastReadAt: 40 }), member('cy', 'Cy', { joinedAt: 55 })];
    const { read, waiting } = splitReaders(members, { senderId: 'me', timestamp: 50 });
    expect(read.map(({ userId }) => userId)).toEqual(['ann']);
    expect(waiting.map(({ userId }) => userId)).toEqual(['ben']);
    expect(everyoneReadUntil(members.slice(0, 3), 'me')).toBe(40);
    expect(everyoneReadUntil([members[0]], 'me')).toBe(0);
  });

  test('forwarding keeps the content and leaves out polls, tasks and unsent messages', () => {
    expect(toForwardDraft(message('a', 'ann', 1, { type: 'voiceNote', message: '', audioUrl: 'u', audioDuration: 3 }))).toEqual({ message: '', isForwarded: true, voiceNote: { audioUrl: 'u', audioDuration: 3 } });
    const attachment = { url: 'u', fileName: 'a.jpg', fileType: 'image/jpeg', fileSize: 1 };
    expect(toForwardDraft(message('a', 'ann', 1, { message: '', attachment, albumId: 'old' }), 'new')).toEqual({ message: '', isForwarded: true, attachment, albumId: 'new' });
    expect(canForwardMessage(message('a', 'ann', 1))).toBe(true);
    expect(canForwardMessage(message('a', 'ann', 1, { type: 'poll' }))).toBe(false);
    expect(canForwardMessage(message('a', 'me', 1, { localState: 'failed' }))).toBe(false);
  });
});

describe('mentions', () => {
  test('finds the name at the cursor, also in the middle of the text', () => {
    expect(findMentionQuery('Hi @An', 6)).toEqual({ start: 3, end: 6, query: 'An' });
    expect(findMentionQuery('Hi @An there', 6)).toEqual({ start: 3, end: 6, query: 'An' });
    expect(findMentionQuery('mail me@home', 12)).toBeNull();
    expect(caretAfterEdit('Hi  there', 'Hi @ there')).toBe(4);
    expect(caretAfterEdit('abc', 'ac')).toBe(1);
    expect(insertMention('Hi @An there', { start: 3, end: 6, query: 'An' }, 'Ann Lee')).toBe('Hi @Ann Lee there');
    expect(isMentionFinished({ start: 0, end: 5, query: 'Ann ' }, ['Ann'])).toBe(true);
    expect(isMentionFinished({ start: 0, end: 4, query: 'Ann' }, ['Ann'])).toBe(false);
  });

  test('counts only whole names still in the text', () => {
    const picked = [{ userId: 'ann', name: 'Ann' }, { userId: 'ben', name: 'Ben' }];
    expect(collectMentions('@Anna and @Ben!yes', picked)).toEqual(['ben']);
    expect(mentionsEveryone('Look, @all')).toBe(true);
    expect(mentionsEveryone('@allison')).toBe(false);
    expect(splitMentions('Hi @Ann Lee, @all', ['Ann', 'Ann Lee'], true)).toEqual([{ text: 'Hi ', isMention: false }, { text: '@Ann Lee', isMention: true }, { text: ', ', isMention: false }, { text: '@all', isMention: true }]);
    expect(matchMembers([member('me', 'Me'), member('ann', 'Mary Ann')], 'an', 'me').map(({ userId }) => userId)).toEqual(['ann']);
  });
});
