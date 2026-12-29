import { expect, mock, test } from 'bun:test';

let friendships = [];
let shouldFail = false;
mock.module('firebase/firestore', () => ({
  collection: (_db, name) => name,
  where: (field, _operator, value) => ({ field, value }),
  query: (_name, ...filters) => filters,
  getDocs: async (filters) => {
    if (shouldFail) throw new Error('Offline');
    return { docs: friendships.filter((row) => filters.every(({ field, value }) => row[field] === value)).map((row) => ({ data: () => row })) };
  },
  getDoc: async () => null, updateDoc: async () => {}, deleteDoc: async () => {}, addDoc: async () => {},
  doc: () => null, limit: () => null, arrayUnion: () => null, arrayRemove: () => null, serverTimestamp: () => null,
}));
mock.module('../firebaseConfig', () => ({ auth: { currentUser: { uid: 'me' } }, db: {} }));
mock.module('../helpers/notificationHelpers', () => ({ notificationHelpers: {} }));
mock.module('./RelationshipDataService', () => ({ relationshipDataService: {} }));
mock.module('./FirestoreBatchReadService', () => ({ firestoreBatchReadService: {} }));
mock.module('./ContactSyncService', () => ({ contactSyncService: {} }));
const { RelationshipService } = await import('./RelationshipService.ts');
const service = RelationshipService.getInstance();

test('friends are found whichever side sent the request', async () => {
  friendships = [
    { userId1: 'me', userId2: 'a', friendshipStatus: 'accepted' },
    { userId1: 'b', userId2: 'me', friendshipStatus: 'accepted' },
    { userId1: 'me', userId2: 'c', friendshipStatus: 'pending' },
    { userId1: 'd', userId2: 'me', friendshipStatus: 'pending' },
    { userId1: 'e', userId2: 'me', friendshipStatus: 'declined' },
    { userId1: 'x', userId2: 'y', friendshipStatus: 'accepted' },
  ];
  expect(Object.fromEntries(await service.getFriendshipDirections('me'))).toEqual({ a: 'accepted', b: 'accepted', c: 'outgoing', d: 'incoming' });
});
test('an accepted friendship wins over a leftover request, and an older status field still counts', async () => {
  friendships = [
    { userId1: 'me', userId2: 'a', friendshipStatus: 'pending' },
    { userId1: 'a', userId2: 'me', friendshipStatus: 'accepted' },
    { userId1: 'b', userId2: 'me', status: 'accepted' },
  ];
  expect(Object.fromEntries(await service.getFriendshipDirections('me'))).toEqual({ a: 'accepted', b: 'accepted' });
});
test('a failed read is reported, never answered as "not friends"', async () => {
  shouldFail = true;
  await expect(service.getFriendshipDirections('me')).rejects.toThrow('Offline');
});
