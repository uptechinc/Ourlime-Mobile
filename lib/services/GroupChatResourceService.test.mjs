import { beforeEach, describe, expect, mock, test } from 'bun:test';

const auth = { currentUser: { uid: 'user-1' } };
const requests = [];
let answer = async () => ({ success: true });
let live = null;

mock.module('@/lib/firebaseConfig', () => ({ app: { options: { storageBucket: 'demo.appspot.com' } }, auth, db: {}, storage: {} }));
mock.module('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: (_functions, name) => async (request) => {
    requests.push({ name, request });
    return { data: await answer(request) };
  },
}));
mock.module('./ChatDataService', () => ({ chatDataService: { newMessageId: () => 'new-id' } }));
mock.module('./LocalCacheService', () => ({ localCacheService: { read: async () => null, write: async () => undefined, remove: async () => undefined, prune: async () => undefined } }));
mock.module('./DiagnosticLogService', () => ({ DiagnosticLogService: { getInstance: () => ({ info() {}, warn() {}, error() {} }) } }));
mock.module('./ResourceErrorService', () => ({ ResourceErrorService: { getInstance: () => ({ normalize: (error) => error }) } }));
mock.module('./GroupChatLiveService', () => ({ groupChatLiveService: { subscribeRows: (_userId, onRows, onError) => { live = { onRows, onError }; return () => { live = null; }; } } }));
mock.module('./GroupChatMessageService', () => ({ groupChatMessageService: { forgetLatest: async () => undefined } }));

const { groupChatResourceService: service } = await import('./GroupChatResourceService.ts');
const { groupChatErrorMessage, groupChatService } = await import('./GroupChatService.ts');
const { useGroupChatStore } = await import('@/lib/store/useGroupChatStore');

const row = (chatId, extra = {}) => ({ chatId, unreadCount: 2, mentionCount: 1, lastReadAt: 10, lastActivityAt: 100, mutedUntil: 0, isPinned: false, isArchived: false, ...extra });
const shown = (chatId) => useGroupChatStore.getState().rows.data?.find((item) => item.chatId === chatId);

beforeEach(() => {
  service.clear();
  requests.length = 0;
  answer = async () => ({ success: true });
  service.start('user-1');
  live.onRows([row('c1'), row('c2', { lastActivityAt: 200 })]);
});

describe('GroupChatResourceService', () => {
  test('rows are sorted by activity and cleared on sign-out', () => {
    expect(useGroupChatStore.getState().rows.data.map(({ chatId }) => chatId)).toEqual(['c2', 'c1']);
    service.clear();
    expect(useGroupChatStore.getState().rows.data).toBeNull();
    expect(live).toBeNull();
  });

  test('a mute shows at once and is taken back when the server refuses', async () => {
    let refuse;
    answer = () => new Promise((_resolve, reject) => { refuse = () => reject(Object.assign(new Error('No.'), { code: 'functions/permission-denied' })); });
    const saving = service.setPreferences(['c1'], { mutedUntil: 500 });
    expect(shown('c1').mutedUntil).toBe(500);
    await Promise.resolve();
    refuse();
    const error = await saving.catch((reason) => reason);
    expect(groupChatErrorMessage(error)).toBe('No.');
    expect(shown('c1').mutedUntil).toBe(0);
  });

  test('preferences go out 100 chats at a time', async () => {
    await service.setPreferences(Array.from({ length: 150 }, (_, index) => `x${index}`), { isPinned: true });
    expect(requests.map(({ request }) => request.chatIds.length)).toEqual([100, 50]);
  });

  test('reading joins quick repeats and is skipped when already known', async () => {
    service.markRead('c1', 90);
    service.markRead('c1', 100);
    expect(shown('c1').unreadCount).toBe(0);
    await new Promise((resolve) => { setTimeout(resolve, 1700); });
    expect(requests.map(({ request }) => request.readAt)).toEqual([90, 100]);
    live.onRows([row('c2', { unreadCount: 0, mentionCount: 0, lastReadAt: 200 })]);
    service.markRead('c2', 200);
    expect(requests).toHaveLength(2);
  });

  test('a read that could not be sent goes again when the app comes back, and not after "mark as unread"', async () => {
    answer = async () => { throw Object.assign(new Error('offline'), { code: 'functions/internal' }); };
    service.markRead('c1', 100);
    service.markRead('c2', 200);
    await new Promise((resolve) => { setTimeout(resolve, 1700); });
    expect(shown('c1').unreadCount).toBe(2);
    answer = async () => ({ success: true });
    await service.markUnread('c2');
    requests.length = 0;
    service.pause();
    service.start('user-1');
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    expect(requests.map(({ request }) => [request.action, request.chatId, request.readAt])).toEqual([['mark_read', 'c1', 100]]);
  });

  test('"mark as unread" also stops a read that is still waiting', async () => {
    service.markRead('c2', 200);
    service.markRead('c2', 300);
    await service.markUnread('c2');
    await new Promise((resolve) => { setTimeout(resolve, 1700); });
    expect(requests.map(({ request }) => request.action)).toEqual(['mark_read', 'mark_unread']);
  });

  test('a bare server code is never shown', () => {
    expect(groupChatErrorMessage(Object.assign(new Error('not-found'), { code: 'functions/not-found' }), 'Not saved.')).toBe('Not saved.');
  });

  test('a message that arrives while a read is saved stays unread', async () => {
    let finish;
    answer = () => new Promise((resolve) => { finish = () => resolve({ success: true }); });
    service.markRead('c1', 100);
    await Promise.resolve();
    live.onRows([row('c1', { unreadCount: 1, mentionCount: 0, lastActivityAt: 300 })]);
    finish();
    await new Promise((resolve) => { setTimeout(resolve, 5); });
    expect(shown('c1').unreadCount).toBe(1);
  });

  test('the open chat shows no unread count, but its real count is still known', () => {
    service.setOpenChat('c1');
    expect(shown('c1').unreadCount).toBe(0);
    expect(service.savedRow('c1').unreadCount).toBe(2);
    service.setOpenChat(null);
    expect(shown('c1').unreadCount).toBe(2);
  });

  test('leaving takes the row off the list', async () => {
    await service.leaveChat('c1');
    expect(shown('c1')).toBeUndefined();
    expect(requests[0]).toEqual({ name: 'manageGroupChats', request: { action: 'leave', chatId: 'c1' } });
  });

  test('requests carry the action and a lost typing ping is ignored', async () => {
    answer = async () => ({ messageId: 'm1', timestamp: 5 });
    expect(await groupChatService.send('c1', 'm1', { message: 'Hi' })).toEqual({ messageId: 'm1', timestamp: 5 });
    expect(requests[0].request).toEqual({ action: 'send', chatId: 'c1', messageId: 'm1', draft: { message: 'Hi' } });
    answer = async () => { throw new Error('offline'); };
    await groupChatService.setTyping('c1', true);
    expect(groupChatErrorMessage(Object.assign(new Error('x'), { code: 'functions/unavailable' }))).toContain('No connection');
  });
});
