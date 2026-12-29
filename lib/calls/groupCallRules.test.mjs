import { describe, expect, test } from 'bun:test';
import { mapGroupCall, mapGroupChat, mapGroupSummary } from '../services/GroupChatMapper';
import { callStatus, gridColumns, isSameSet, isStillIn, orderPeople, peopleOf, pictureSize, readCallError, speakingUids, tileHeight } from './groupCallRules';

const person = (userId, uid, joinedAt) => ({ userId, uid, joinedAt, name: userId, profileImage: '', sessionId: `s-${userId}` });
const call = { callId: 'k', participants: { bo: person('bo', 2, 20), me: person('me', 1, 30), ann: person('ann', 3, 10) } };
const channel = { present: new Set([2]), withSound: new Set([2, 3]), withPicture: new Set([2, 3]), speaking: new Set([2, 3]), isMeSpeaking: true, isMeMuted: false, isMyCameraOn: false };
const serverError = (code, message) => Object.assign(new Error(message), { code: `functions/${code}` });

describe('group call rules', () => {
  test('I come first, the others in the order they joined', () => {
    expect(orderPeople(call, 'me').map(({ userId }) => userId)).toEqual(['me', 'ann', 'bo']);
    expect(orderPeople(null, 'me')).toEqual([]);
  });

  test('someone not in the channel yet is joining: no sound, no speaking, no picture', () => {
    const [me, ann, bo] = peopleOf(call, 'me', channel);
    expect(me).toMatchObject({ isMe: true, isConnected: true, isMuted: false, isSpeaking: true, hasVideo: false });
    expect(ann).toMatchObject({ isConnected: false, isMuted: true, isSpeaking: false, hasVideo: false });
    expect(bo).toMatchObject({ isConnected: true, isMuted: false, isSpeaking: true, hasVideo: true });
    expect(peopleOf(call, 'me', { ...channel, isMeMuted: true })[0]).toMatchObject({ isMuted: true, isSpeaking: false });
  });

  test('the grid stays readable from 1 to 32 people', () => {
    expect([1, 2, 3, 8, 9, 32].map((count) => gridColumns(count, true))).toEqual([1, 1, 2, 2, 3, 3]);
    expect([1, 2, 4, 5, 10].map((count) => gridColumns(count, false))).toEqual([1, 2, 2, 3, 4]);
    expect(tileHeight(2, 1, 608, 8, 132)).toBe(300);
    expect(tileHeight(32, 3, 608, 8, 132)).toBe(132);
  });

  test('pictures: none out of sight, small with many people', () => {
    expect([pictureSize(false, 2), pictureSize(true, 4), pictureSize(true, 5)]).toEqual(['none', 'sharp', 'small']);
  });

  test('quiet noise is not speaking', () => {
    expect(speakingUids([{ uid: 1, volume: 3 }, { uid: 2, volume: 90 }])).toEqual([2]);
    expect(isSameSet(new Set([1, 2]), [2, 1])).toBe(true);
    expect(isSameSet(new Set([1]), [])).toBe(false);
  });

  test('my place is this device in this call', () => {
    expect(isStillIn(call, 'k', 'me', 's-me')).toBe(true);
    expect(isStillIn(call, 'k', 'me', 'other')).toBe(false);
    expect(isStillIn(call, 'new', 'me', 's-me')).toBe(false);
    expect(isStillIn(null, 'k', 'me', 's-me')).toBe(false);
  });

  test('the server\'s sentence is shown, a missing answer is not taken for a no', () => {
    expect(readCallError(serverError('failed-precondition', 'This call has ended.'))).toEqual({ message: 'This call has ended.', isRefused: true, isFinal: true });
    expect(readCallError(serverError('resource-exhausted', 'Wait a moment.'))).toMatchObject({ isRefused: true, isFinal: false });
    expect(readCallError(serverError('unavailable', 'Calls are not available right now.'))).toMatchObject({ message: 'Calls are not available right now.', isRefused: true, isFinal: false });
    ['internal', 'deadline-exceeded', 'unavailable'].forEach((code) => expect(readCallError(serverError(code, code))).toMatchObject({ isRefused: false, isFinal: false }));
    expect(readCallError(new TypeError('Network request failed')).message).toContain('Check your connection');
  });

  test('the status line', () => {
    expect(callStatus({ phase: 'connecting', people: [] })).toBe('Connecting…');
    expect(callStatus({ phase: 'in_call', people: [1] })).toBe('Waiting for others to join');
    expect(callStatus({ phase: 'in_call', people: [1, 2, 3] })).toBe('3 people');
  });
});

describe('reading calls', () => {
  const ongoingCall = { callId: 'k', isVideo: true, startedBy: 'ann', startedByName: 'Ann', startedAt: 5 };
  test('a chat and its row have the call only while it goes on', () => {
    expect(mapGroupChat('c', { ongoingCall }).ongoingCall).toEqual(ongoingCall);
    expect(mapGroupSummary('c', { ongoingCall }).ongoingCall).toEqual(ongoingCall);
    expect('ongoingCall' in mapGroupChat('c', {})).toBe(false);
    expect('ongoingCall' in mapGroupSummary('c', { ongoingCall: {} })).toBe(false);
  });

  test('the people of a call; anything unexpected is no call', () => {
    const read = mapGroupCall('c', { ...ongoingCall, participants: { bo: { uid: 7, name: 'Bo', sessionId: 's', joinedAt: 9 }, odd: 3 } });
    expect(read).toMatchObject({ chatId: 'c', callId: 'k', participants: { bo: { userId: 'bo', uid: 7, name: 'Bo', sessionId: 's', joinedAt: 9 }, odd: { uid: 0, name: 'Member' } } });
    expect(mapGroupCall('c', undefined)).toBeNull();
  });
});
