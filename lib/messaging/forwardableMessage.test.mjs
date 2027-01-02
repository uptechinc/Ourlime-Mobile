import { expect, test } from 'bun:test';
import { toForwardable } from './forwardableMessage.ts';

const base = { senderId: 'ann', receiverId: 'ben', message: 'Hi', timestamp: { seconds: 5, nanoseconds: 0 }, status: 'sent' };

test('text, album photos and cards keep their content', () => {
  expect(toForwardable(base, 'm1')).toEqual({ id: 'm1', senderId: 'ann', senderName: '', senderImage: '', message: 'Hi', type: 'text', timestamp: 5000 });
  const attachment = { url: 'u', fileName: 'a.jpg', fileType: 'image/jpeg', fileSize: 1 };
  expect(toForwardable({ ...base, attachment, albumId: 'al' }, 'm2')).toMatchObject({ type: 'text', attachment, albumId: 'al' });
  const location = { latitude: 1, longitude: 2, label: 'Park' };
  expect(toForwardable({ ...base, location }, 'm3')).toMatchObject({ type: 'location', location });
});

test('stickers and voice notes are read from flat and nested fields', () => {
  const sticker = { stickerId: 's', stickerUrl: 'u', packId: 'giphy', stickerWidth: 240, stickerHeight: 180 };
  expect(toForwardable({ ...base, message: '', ...sticker }, 'm1')).toMatchObject({ type: 'sticker', ...sticker });
  expect(toForwardable({ ...base, message: '', stickerData: { type: 'sticker', ...sticker } }, 'm1')).toMatchObject({ type: 'sticker', ...sticker });
  expect(toForwardable({ ...base, message: '', audioUrl: 'a', audioDuration: 3 }, 'm1')).toMatchObject({ type: 'voiceNote', audioUrl: 'a', audioDuration: 3 });
});
