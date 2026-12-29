import { describe, expect, test } from 'bun:test';
import { describeSpecialDraft, isGroupMessageVisible, isGroupPollClosed, pendingGroupMessage } from '../messaging/groupTimeline.ts';
import { toBubbleMessage } from '../messaging/groupChatBubble.ts';
import { mapAnnouncementReply, mapGroupChat, mapGroupMember, mapGroupMessage, mapGroupSummary } from './GroupChatMapper.ts';

const stamp = (seconds) => ({ seconds, nanoseconds: 0 });
const map = (fields) => mapGroupMessage('m1', { senderId: 'a', message: 'Hi', timestamp: stamp(1), ...fields });

describe('events, places, contacts and the other newer fields on the phone', () => {
  test('an event keeps its times and only answers the app knows', () => {
    const { event, type } = map({ type: 'event', event: { title: 'Picnic', place: 'Park', startsAt: stamp(100), endsAt: 200_000, responses: { b: 'going', c: 'perhaps' }, isCancelled: false } });
    expect(type).toBe('event');
    expect(event).toEqual({ title: 'Picnic', description: '', place: 'Park', startsAt: 100_000, endsAt: 200_000, responses: { b: 'going' }, isCancelled: false });
  });

  test('an event without a title or a time shows as its text only', () => {
    expect(map({ type: 'event', event: { title: '', startsAt: stamp(5) } }).event).toBeUndefined();
    expect(map({ type: 'event', event: { title: 'Picnic' } }).event).toBeUndefined();
  });

  test('a place outside the world is not a place', () => {
    expect(map({ type: 'location', location: { latitude: 10.5, longitude: -61.4, label: 'Home' } }).location).toEqual({ latitude: 10.5, longitude: -61.4, label: 'Home' });
    expect(map({ type: 'location', location: { latitude: 95, longitude: 0 } }).location).toBeUndefined();
    expect(map({ type: 'location', location: { latitude: 'x', longitude: 0 } }).location).toBeUndefined();
  });

  test('a contact needs a person', () => {
    expect(map({ type: 'contact', contact: { userId: 'b', name: 'Bo' } }).contact).toEqual({ userId: 'b', name: 'Bo', userName: '', profileImage: '' });
    expect(map({ type: 'contact', contact: { name: 'Bo' } }).contact).toBeUndefined();
  });

  test('album, replies and the time a message disappears', () => {
    expect(map({ albumId: 'al', replyCount: 3, expiresAt: stamp(9) })).toMatchObject({ albumId: 'al', replyCount: 3, expiresAt: 9000 });
    const plain = map({});
    expect('albumId' in plain || 'replyCount' in plain || 'expiresAt' in plain).toBe(false);
  });

  test('a poll keeps its closing time and switches', () => {
    const poll = map({ type: 'poll', poll: { question: 'When?', options: [{ id: '1', text: 'Now' }], closesAt: stamp(50), hidesVoters: true, allowsNewOptions: true } }).poll;
    expect(poll).toMatchObject({ closesAt: 50_000, hidesVoters: true, allowsNewOptions: true, closed: false });
    expect(isGroupPollClosed(poll, 49_999)).toBe(false);
    expect(isGroupPollClosed(poll, 50_000)).toBe(true);
    expect(isGroupPollClosed({ ...poll, closesAt: undefined, closed: true }, 0)).toBe(true);
  });

  test('members keep their tag, rows their notifications choice, replies their text', () => {
    expect(mapGroupMember('b', { name: 'Bo', tag: 'Treasurer' }).tag).toBe('Treasurer');
    expect('tag' in mapGroupMember('b', { name: 'Bo' })).toBe(false);
    expect(mapGroupSummary('c1', { notifyFor: 'mentions' }).notifyFor).toBe('mentions');
    expect(mapGroupSummary('c1', { notifyFor: 'x' }).notifyFor).toBe('all');
    expect(mapAnnouncementReply('r1', { senderId: 'b', senderName: 'Bo', message: 'Yes', timestamp: stamp(2) })).toEqual({ id: 'r1', senderId: 'b', senderName: 'Bo', senderImage: '', message: 'Yes', timestamp: 2000 });
  });

  test('a group outside every Community and one from before the newer settings', () => {
    expect(mapGroupChat('c1', { isStandalone: true, communityId: '' })).toMatchObject({ isStandalone: true, communityId: '' });
    expect(mapGroupChat('c2', { communityId: 'k' })).toMatchObject({ isStandalone: false, disappearAfterMs: 0, hidesMembers: false });
  });

  test('a message past its time is gone', () => {
    const message = { id: '1', senderId: 'a', senderName: '', senderImage: '', message: 'x', type: 'text', timestamp: 5, expiresAt: 100 };
    expect(isGroupMessageVisible(message, 'b', 0, 99)).toBe(true);
    expect(isGroupMessageVisible(message, 'b', 0, 100)).toBe(false);
  });

  test('the copy shown while sending has its type and words an older app could show', () => {
    const author = { userId: 'a', name: 'Ann', profileImage: '' };
    const place = { latitude: 10.5, longitude: -61.4, label: '' };
    expect(describeSpecialDraft({ location: place })).toBe('Location: 10.50000, -61.40000');
    expect(describeSpecialDraft({ event: { title: 'Picnic', description: '', place: '', startsAt: new Date(2026, 0, 3, 14, 0).getTime() } })).toMatch(/^Event: Picnic, Sat/);
    const pending = pendingGroupMessage('1', 5, author, { message: '', location: place });
    expect(pending).toMatchObject({ type: 'location', location: place, message: 'Location: 10.50000, -61.40000' });
  });

  test('the shared bubble gets none of the group-only parts', () => {
    const bubble = toBubbleMessage({ ...map({ type: 'location', location: { latitude: 1, longitude: 2 }, albumId: 'al', replyCount: 2 }) }, 'b');
    for (const key of ['location', 'event', 'contact', 'albumId', 'replyCount', 'expiresAt', 'poll']) expect(key in bubble).toBe(false);
  });
});
