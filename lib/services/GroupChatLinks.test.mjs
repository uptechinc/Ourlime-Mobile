import { expect, mock, test } from 'bun:test';

mock.module('react-native', () => ({ Platform: { OS: 'android' }, Share: {}, NativeModules: {}, TurboModuleRegistry: { get: () => null } }));
mock.module('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));

const { deepLinkService } = await import('./DeepLinkService.ts');
const routeOf = (link) => deepLinkService.resolve(link).route;
const GROUP = '3f2b8c1e-0a4d-4c6e-9b1f-2d7a5e8c9b01';

test('a link to a group outside any Community opens that group', () => {
  expect(routeOf(`/messages?chat=${GROUP}`)).toBe(`/communities/chat/${GROUP}`);
});

test('a person in the same place, or nothing, still opens the chats', () => {
  expect(routeOf('/messages?chat=Zk3hT9personUserId')).toBe('/chat');
  expect(routeOf('/messages')).toBe('/chat');
});

test('a link to one message opens the group at that message', () => {
  expect(routeOf(`/messages?chat=${GROUP}&message=m1`)).toBe(`/communities/chat/${GROUP}?message=m1`);
  expect(routeOf(`/communities/c1?tab=chats&chat=${GROUP}&message=m1`)).toBe(`/communities/chat/${GROUP}?message=m1`);
});

test('a group of a Community opens as before', () => {
  expect(routeOf(`/communities/c1?tab=chats&chat=${GROUP}`)).toBe(`/communities/chat/${GROUP}`);
});
