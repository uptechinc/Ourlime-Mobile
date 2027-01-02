import { describe, expect, test } from 'bun:test';
import { chatListTime, communityPreview, describeSelection, groupByCommunity, needsAttention, selectChats, toCommunityItem, toPersonItem } from './chatList';
import { chatsOfViewer, communityHomeRows, upcomingEventTime } from './communityHome';
import { ownMutesOf, planUnmuteAll } from './communityMute';
import { describeSkipped } from './groupChatText';

const NOW = new Date(2026, 5, 17, 15, 0).getTime();
const HOUR = 3_600_000;
const person = (uid, changes = {}) => toPersonItem({ uid, firstName: uid, lastName: '', userName: `${uid}user`, unreadCount: 0, lastMessage: 'Hi', lastMessageSenderId: uid, lastMessageTime: { seconds: NOW / 1000 }, ...changes }, 'me', NOW);
const row = (chatId, changes = {}) => ({ chatId, communityId: 'c1', communityTitle: 'Uptech', communityImageUrl: '', kind: 'group', name: chatId, imageUrl: '', role: 'member', unreadCount: 0, mentionCount: 0, lastMessagePreview: 'Hello', lastMessageSenderId: 'ann', lastMessageSenderName: 'Ann Lee', lastMessageType: 'text', lastActivityAt: NOW, lastReadAt: 0, clearedAt: 0, isPinned: false, isArchived: false, mutedUntil: 0, ...changes });
const community = (chatId, changes) => toCommunityItem(row(chatId, changes), NOW);
const keys = (rows) => rows.map((entry) => entry.key);

describe('chat list', () => {
  test('both kinds share one order: pinned first, then the latest activity', () => {
    const items = [person('ann', { lastMessageTime: { seconds: NOW / 1000 - 60 } }), community('general'), community('old', { isPinned: true, lastActivityAt: 5 })];
    expect(keys(selectChats(items, 'all', ''))).toEqual(['community:old', 'community:general', 'person:ann']);
  });

  test('a call that goes on brings its chat up', () => {
    const ongoingCall = { callId: 'k', isVideo: false, startedBy: 'ann', startedByName: 'Ann', startedAt: NOW + 1 };
    const items = [community('newer'), community('calling', { lastActivityAt: NOW - HOUR, ongoingCall })];
    expect(keys(selectChats(items, 'all', ''))).toEqual(['community:calling', 'community:newer']);
  });

  test('archived chats show only under Archived, and stay by activity there', () => {
    const items = [person('ann', { isArchived: true }), community('old', { isArchived: true, isPinned: true, lastActivityAt: 5 }), community('general')];
    expect(keys(selectChats(items, 'all', ''))).toEqual(['community:general']);
    expect(keys(selectChats(items, 'archived', ''))).toEqual(['person:ann', 'community:old']);
  });

  test('friends without messages show only when searched for; a search also finds Community names and archived chats', () => {
    const items = [person('ben', { lastMessage: '', lastMessageTime: undefined }), community('general', { isArchived: true })];
    expect(selectChats(items, 'all', '')).toEqual([]);
    expect(keys(selectChats(items, 'all', 'BEN'))).toEqual(['person:ben']);
    expect(keys(selectChats(items, 'all', '@benuser'))).toEqual(['person:ben']);
    expect(keys(selectChats(items, 'unread', 'uptech'))).toEqual(['community:general']);
  });

  test('my own last message never counts as unread', () => {
    expect(person('ann', { unreadCount: 3, lastMessageSenderId: 'me' }).unreadCount).toBe(0);
    expect(person('ann', { unreadCount: 3 }).unreadCount).toBe(3);
  });

  test('the badge leaves out archived and muted chats, except a muted chat with a mention', () => {
    expect(needsAttention(person('ann', { unreadCount: 1 }))).toBe(true);
    expect(needsAttention(person('ann', { unreadCount: 1, mutedUntil: NOW + HOUR }))).toBe(false);
    expect(needsAttention(person('ann', { unreadCount: 1, mutedUntil: NOW - HOUR }))).toBe(true);
    expect(needsAttention(community('general', { unreadCount: 2, mutedUntil: NOW + HOUR }))).toBe(false);
    expect(needsAttention(community('general', { unreadCount: 2, mentionCount: 1, mutedUntil: NOW + HOUR }))).toBe(true);
    expect(needsAttention(community('general', { unreadCount: 2, mentionCount: 1, isArchived: true }))).toBe(false);
  });

  test('under Communities, chats stand below their Community with Announcements first', () => {
    const items = [community('design', { lastActivityAt: 90 }), community('news', { kind: 'announcements', lastActivityAt: 10 }), community('family', { communityId: 'c2', communityTitle: 'Family', lastActivityAt: 100 })];
    expect(keys(groupByCommunity(items))).toEqual(['heading:c2', 'community:family', 'heading:c1', 'community:news', 'community:design']);
  });

  test('under Communities, pinned chats come right after Announcements', () => {
    const items = [community('design', { lastActivityAt: 90 }), community('plans', { isPinned: true, lastActivityAt: 5 }), community('news', { kind: 'announcements', lastActivityAt: 1 })];
    expect(keys(groupByCommunity(items))).toEqual(['heading:c1', 'community:news', 'community:plans', 'community:design']);
  });

  test('groups outside any Community stand under their own heading, last', () => {
    const items = [community('own', { communityId: '', communityTitle: '', lastActivityAt: 500 }), community('general')];
    expect(keys(groupByCommunity(items))).toEqual(['heading:c1', 'community:general', 'heading:', 'community:own']);
  });

  test('Unread lists exactly the chats its number counts', () => {
    const items = [community('general', { unreadCount: 2 }), community('lunch', { unreadCount: 3, mutedUntil: NOW + HOUR }), community('asked', { unreadCount: 1, mentionCount: 1, mutedUntil: NOW + HOUR })];
    expect(keys(selectChats(items, 'unread', '')).sort()).toEqual(['community:asked', 'community:general']);
  });

  test('a search also finds the last message, but not the text behind a call line', () => {
    const items = [community('general', { lastMessagePreview: 'The Caterer called' }), person('ann', { lastMessage: 'caterer is booked' }), person('ben', { lastMessage: '[SYS:CALL_ENDED]' })];
    expect(keys(selectChats(items, 'all', 'caterer')).sort()).toEqual(['community:general', 'person:ann']);
    expect(selectChats(items, 'all', 'sys:')).toEqual([]);
  });

  test('the preview names the sender, except for system lines and an empty chat', () => {
    expect(communityPreview(row('general'), 'me')).toBe('Ann: Hello');
    expect(communityPreview(row('general', { lastMessageSenderId: 'me' }), 'me')).toBe('You: Hello');
    expect(communityPreview(row('general', { lastMessageType: 'system', lastMessagePreview: 'Ann joined' }), 'me')).toBe('Ann joined');
    expect(communityPreview(row('general', { lastMessagePreview: '' }), 'me')).toBe('No messages yet');
  });

  test('the selection bar offers to undo only what every chosen chat has', () => {
    const selection = describeSelection([community('a', { isPinned: true, unreadCount: 1 }), person('ann', { isPinned: true })]);
    expect(selection).toEqual({ allPinned: true, allArchived: false, allMuted: false, anyUnread: true, people: 1, communityChats: 1, leavableChats: 1, standaloneChats: 0 });
    expect(describeSelection([community('news', { kind: 'announcements' }), community('own', { communityId: '' })])).toMatchObject({ communityChats: 2, leavableChats: 1, standaloneChats: 1 });
    expect(describeSelection([]).allPinned).toBe(false);
  });

  test('times count calendar days', () => {
    expect(chatListTime(new Date(2026, 5, 17, 0, 5).getTime(), NOW)).toBe('12:05 AM');
    expect(chatListTime(new Date(2026, 5, 16, 23, 0).getTime(), NOW)).toBe('Yesterday');
    expect(chatListTime(new Date(2026, 5, 15, 9, 0).getTime(), NOW)).toBe('Mon');
    expect(chatListTime(new Date(2026, 5, 1).getTime(), NOW)).toBe('Jun 1');
    expect(chatListTime(new Date(2025, 5, 1).getTime(), NOW)).toBe('Jun 1, 2025');
    expect(chatListTime(0, NOW)).toBe('');
  });
});

describe('Community home', () => {
  const chat = (id, changes = {}) => ({ id, communityId: 'c1', communityTitle: 'Uptech', communityImageUrl: '', kind: 'group', name: id, description: '', imageUrl: '', visibility: 'open', memberCount: 1, lastMessage: null, lastActivityAt: 1, isMember: false, viewerRole: 'none', hasRequested: false, pendingRequests: 0, ...changes });
  const home = { chats: [chat('news', { kind: 'announcements', isMember: true, viewerRole: 'member' }), chat('general', { kind: 'general', isMember: true, viewerRole: 'admin' }), chat('design'), chat('staff', { pendingRequests: 2 })] };

  test('waiting requests, Announcements, your chats, then those to join; live rows win', () => {
    const mine = chatsOfViewer(home, [row('general', { kind: 'general', unreadCount: 4 }), row('elsewhere', { communityId: 'c2' })], 'c1', NOW);
    expect(mine.map((item) => [item.chat.chatId, item.unreadCount])).toEqual([['news', 0], ['general', 4]]);
    expect(keys(communityHomeRows(home, mine))).toEqual(['actions', 'requests:staff', 'community:news', 'section:mine', 'community:general', 'section:joinable', 'joinable:design', 'joinable:staff']);
    expect(communityHomeRows(home, mine).filter((entry) => entry.kind === 'section').map((entry) => entry.title)).toEqual(["Groups you're in", 'Groups you can join']);
  });

  test('a pinned chat stands right after Announcements', () => {
    const rows = [row('news', { kind: 'announcements', lastActivityAt: 1 }), row('general', { kind: 'general' }), row('design', { isPinned: true, lastActivityAt: 2 }), row('old', { lastActivityAt: 3 })];
    expect(chatsOfViewer(null, rows, 'c1', NOW).map((item) => item.chat.chatId)).toEqual(['news', 'design', 'general', 'old']);
  });

  test('suggestions to answer stand above Announcements, the next events below', () => {
    const events = [{ chatId: 'general', chatName: 'General', messageId: 'm1', event: { title: 'Picnic', startsAt: NOW } }];
    const mine = chatsOfViewer(home, [], 'c1', NOW);
    expect(keys(communityHomeRows({ ...home, pendingSuggestions: 2, upcomingEvents: events }, mine)).slice(0, 6)).toEqual(['actions', 'requests:staff', 'suggestions', 'community:news', 'section:events', 'event:general:m1']);
  });

  test('an event says today and tomorrow', () => {
    const at = new Date();
    at.setHours(14, 0, 0, 0);
    expect(upcomingEventTime(at.getTime())).toBe('Today, 2:00 PM');
    at.setDate(at.getDate() + 1);
    expect(upcomingEventTime(at.getTime())).toBe('Tomorrow, 2:00 PM');
  });

  test('a chat just joined is not offered again, also before the home is loaded again', () => {
    const mine = chatsOfViewer(home, [row('design')], 'c1', NOW);
    expect(keys(communityHomeRows(home, mine))).not.toContain('joinable:design');
    expect(keys(communityHomeRows(null, mine.slice(2)))).toEqual(['actions', 'section:mine', 'community:design']);
  });
});

describe('mute all and unmute all', () => {
  const muted = (chatId, mutedUntil) => community(chatId, { mutedUntil });

  test('a chat muted on its own before stays muted', () => {
    const before = [community('general'), muted('lunch', NOW + 5 * HOUR)];
    const after = [muted('general', NOW + HOUR), muted('lunch', NOW + HOUR)];
    expect(planUnmuteAll(after, ownMutesOf(before), NOW)).toEqual({ unmute: ['general'], keep: [{ chatId: 'lunch', name: 'lunch', mutedUntil: NOW + 5 * HOUR }] });
  });

  test('a mute that ended, or was undone since, does not come back', () => {
    const items = [muted('general', NOW + HOUR), muted('lunch', NOW + HOUR), community('design')];
    expect(planUnmuteAll(items, { lunch: NOW - 1, design: NOW + HOUR }, NOW)).toEqual({ unmute: ['general', 'lunch', 'design'], keep: [] });
  });

  test('when every chat had its own mute, all are unmuted', () => {
    const items = [muted('general', NOW + HOUR), muted('lunch', NOW + HOUR)];
    expect(planUnmuteAll(items, { general: NOW + HOUR, lunch: NOW + HOUR }, NOW).keep).toEqual([]);
  });
});

describe('people who were not added', () => {
  const names = { a: 'Ann', b: 'Ben', c: 'Cy', d: 'Di' };
  const nameOf = (userId) => names[userId] ?? '';
  test('says who, and why when there is one reason', () => {
    expect(describeSkipped([], nameOf)).toBeNull();
    expect(describeSkipped([{ userId: 'a', reason: 'banned' }], nameOf)).toBe('Ann was not added: banned from the Community.');
    expect(describeSkipped([{ userId: 'a', reason: 'full' }, { userId: 'b', reason: 'full' }], nameOf)).toBe('Not added, the group is full: Ann, Ben.');
    expect(describeSkipped(['a', 'b', 'c', 'd'].map((userId) => ({ userId, reason: 'unavailable' })), nameOf)).toBe('Not added: Ann, Ben, Cy and 1 more.');
  });
});
