import { describe, expect, test } from 'bun:test';
import { businessChatId, businessPeerName, businessTimeline, countUnreadBusinessChats, describeBusinessProduct, listedBusinessChats, listenAgainDelay, readBusinessChat, startBusinessChat, takeBusinessChatStart } from './businessChats';

const at = (seconds, nanoseconds = 0) => ({ seconds, nanoseconds });
const record = (changes = {}) => ({
  participants: ['me', 'ann'],
  lastMessageTime: at(100),
  unreadBy: { me: 2 },
  productContext: { productId: 'p1', productTitle: 'Lamp', productImage: '', colorVariant: 'Blue', sizeVariant: null, price: '20.00' },
  participantInfo: { ann: { firstName: 'Ann', lastName: 'Lee', userName: 'annlee' } },
  ...changes,
});

describe('business chats', () => {
  test('both members share one chat id', () => {
    expect(businessChatId('b', 'a')).toBe(businessChatId('a', 'b'));
  });

  test('reads the other person, the listing and the unread count', () => {
    const chat = readBusinessChat('ann_me', record(), 'me');
    expect(chat).toMatchObject({ peerId: 'ann', unreadCount: 2, lastMessageAt: 100_000 });
    expect(businessPeerName(chat.peer)).toBe('Ann Lee');
    expect(describeBusinessProduct(chat.product)).toBe('Blue · $20.00');
    expect(readBusinessChat('x', record({ participants: ['bob', 'ann'] }), 'me')).toBeNull();
  });

  test('an old chat counts its own unread messages and has no saved name', () => {
    const messages = [{ senderId: 'ann', receiverId: 'me', message: 'Hi', status: 'sent', timestamp: at(1) }, { senderId: 'me', receiverId: 'ann', message: 'Yo', status: 'sent', timestamp: at(2) }];
    const chat = readBusinessChat('old', record({ unreadBy: undefined, participantInfo: undefined, messages }), 'me');
    expect(chat.unreadCount).toBe(1);
    expect(chat.legacyMessages.map((message) => message.id)).toEqual(['ann:1:0', 'me:2:0']);
    expect(businessPeerName(chat.peer)).toBe('Ourlime member');
  });

  test('a deleted chat leaves the list and the badge until a newer message', () => {
    const deleted = readBusinessChat('a', record({ clearedAt: { me: at(100) } }), 'me');
    const active = readBusinessChat('b', record({ clearedAt: { me: at(99) } }), 'me');
    expect(listedBusinessChats([deleted, active])).toEqual([active]);
    expect(countUnreadBusinessChats([deleted, active])).toBe(1);
  });

  test('the saved message takes the place of the sending one; deleted ones stay away', () => {
    const local = [{ id: 'one', timestamp: at(5), localState: 'pending' }, { id: 'two', timestamp: at(3), localState: 'failed' }];
    const saved = [{ id: 'one', timestamp: at(6) }, { id: 'old', timestamp: at(4) }, { id: 'hidden', timestamp: at(7), deletedFor: ['me'] }];
    const timeline = businessTimeline(saved, local, 'me', 4_000);
    expect(timeline.map((message) => [message.id, message.localState])).toEqual([['two', 'failed'], ['one', undefined]]);
  });

  test('a stopped list is listened to again, less often each time', () => {
    expect([1, 2, 3, 4, 5, 50].map(listenAgainDelay)).toEqual([5_000, 10_000, 20_000, 40_000, 60_000, 60_000]);
  });

  test('the listing is handed over once', () => {
    startBusinessChat('ann', { productId: 'p' }, 'Ann');
    expect(takeBusinessChatStart('bob')).toBeNull();
    expect(takeBusinessChatStart('ann').sellerName).toBe('Ann');
    expect(takeBusinessChatStart('ann')).toBeNull();
  });
});
