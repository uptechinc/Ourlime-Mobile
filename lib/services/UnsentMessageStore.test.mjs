import { describe, expect, test } from 'bun:test';
import { Timestamp } from 'firebase/firestore';
import { stopAlbum } from '../messaging/albumQueue.ts';
import { arrivedDirectIds, reviveUnsentDirect, withUnsentDirect } from '../messaging/unsentDirectMessages.ts';
import { UnsentMessageStore } from './UnsentMessageStore.ts';

const at = (milliseconds) => Timestamp.fromMillis(1_800_000_000_000 + milliseconds);
const message = (id, time, extra = {}) => ({ id, senderId: 'ann', receiverId: 'ben', message: '', status: 'sent', timestamp: at(time), ...extra });
const photo = (id, time, localState = 'pending') => ({
  message: message(id, time, { albumId: 'album', localState, attachment: { url: `file:///${id}.jpg`, fileName: `${id}.jpg`, fileType: 'image/jpeg', fileSize: 1 } }),
  content: { text: '', albumId: 'album' },
  localFile: { kind: 'attachment', uri: `file:///${id}.jpg`, fileName: `${id}.jpg`, mimeType: 'image/jpeg' },
});
/** The phone's storage: everything becomes text on the way, as in SQLite. */
const phone = () => {
  const saved = new Map();
  return {
    saved,
    read: async (_userId, namespace, key) => (saved.has(namespace + key) ? { data: JSON.parse(saved.get(namespace + key)), isExpired: false } : null),
    write: async (_userId, namespace, key, data) => { saved.set(namespace + key, JSON.stringify(data)); },
    remove: async (_userId, namespace, key) => { saved.delete(namespace + key); },
  };
};
const openStore = (cache) => new UnsentMessageStore({ namespace: 'directChatUnsent', cache, revive: reviveUnsentDirect });
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));
const idsOf = (store) => store.list('ann', 'chat').map((entry) => entry.message.id);

describe('1:1 messages that were not sent', () => {
  test('leaving during an album keeps every photo that did not go, also after the app was closed', async () => {
    const cache = phone();
    const store = openStore(cache);
    const photos = [photo('p1', 1), photo('p2', 2), photo('p3', 3)];
    photos.forEach((item) => store.keep('ann', 'chat', item));
    store.drop('ann', 'chat', ['p1']);
    // p2 was going up when the chat was left.
    store.keep('ann', 'chat', { ...photos[1], message: { ...photos[1].message, localState: 'failed' } });
    const discarded = [];
    const outbox = { keep: (pending, content, localFile) => store.keep('ann', 'chat', { message: pending, content, localFile }) };
    stopAlbum([{ pending: photos[2].message, content: photos[2].content, localFile: photos[2].localFile }], true, outbox, (id) => discarded.push(id));
    expect(discarded).toEqual([]);
    await settle();

    const reopened = openStore(cache);
    await reopened.load('ann', 'chat');
    expect(idsOf(reopened)).toEqual(['p2', 'p3']);
    const [first] = reopened.list('ann', 'chat');
    expect(first.message.localState).toBe('failed');
    expect(first.message.timestamp.toMillis()).toBe(at(2).toMillis());
    expect(first.localFile.uri).toBe('file:///p2.jpg');
  });

  test('cancelling the upload takes the rest of the album away', () => {
    const discarded = [];
    const kept = [];
    stopAlbum([photo('p2', 2), photo('p3', 3)].map(({ message: pending, content, localFile }) => ({ pending, content, localFile })), false, { keep: (pending) => kept.push(pending.id) }, (id) => discarded.push(id));
    expect({ discarded, kept }).toEqual({ discarded: ['p2', 'p3'], kept: [] });
  });

  test('a quote keeps a real time, and a broken record is left out', async () => {
    const cache = phone();
    const store = openStore(cache);
    const replyTo = { messageId: 'm', originalMessage: 'Hi', originalSenderId: 'ben', originalTimestamp: at(0) };
    const quoted = photo('q', 5);
    store.keep('ann', 'chat', { ...quoted, message: { ...quoted.message, replyTo }, content: { ...quoted.content, replyTo } });
    await settle();
    const records = JSON.parse(cache.saved.get('directChatUnsentchat'));
    cache.saved.set('directChatUnsentchat', JSON.stringify([...records, { message: { id: 'broken' }, content: { text: '' } }]));
    const reopened = openStore(cache);
    await reopened.load('ann', 'chat');
    expect(idsOf(reopened)).toEqual(['q']);
    expect(reopened.list('ann', 'chat')[0].content.replyTo.originalTimestamp).toBeInstanceOf(Timestamp);
    expect(reopened.list('ann', 'chat')[0].message.replyTo.originalTimestamp.toMillis()).toBe(at(0).toMillis());
  });

  test('deleting the chat from the list also drops what an earlier visit left, but not one still going out', async () => {
    const cache = phone();
    openStore(cache).keep('ann', 'chat', photo('old', 1, 'failed'));
    await settle();
    const store = openStore(cache);
    store.keep('ann', 'chat', photo('sending', 2));
    await store.dropFailed('ann', 'chat');
    expect(idsOf(store)).toEqual(['sending']);
  });

  test('they show in their place, once, and not when they did arrive', () => {
    const loaded = [message('a', 1), message('p1', 2, { localState: 'pending' }), message('b', 4), message('p3', 5)];
    const unsent = [photo('p1', 2, 'failed'), photo('p2', 3, 'failed'), photo('p3', 5, 'failed')];
    expect(arrivedDirectIds(unsent, loaded)).toEqual(['p3']);
    const shown = withUnsentDirect(loaded, unsent, false);
    expect(shown.map((item) => item.id)).toEqual(['a', 'p1', 'p2', 'b', 'p3']);
    expect(shown[1].localState).toBe('failed');
    expect(shown[4].localState).toBeUndefined();
    // From before the loaded part: it waits until that part is loaded.
    expect(withUnsentDirect([message('b', 4)], [photo('p2', 3, 'failed')], true).map((item) => item.id)).toEqual(['b']);
    expect(withUnsentDirect(loaded, [], false)).toBe(loaded);
  });
});
