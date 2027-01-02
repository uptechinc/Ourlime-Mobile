import { expect, test } from 'bun:test';
import { findChatPhoto, toChatPhoto } from './chatPhoto.ts';

test('a photo keeps the name and type it was sent with', () => {
  const attachment = { url: 'https://x/1', fileName: 'beach.png', fileType: 'image/png', fileSize: 1 };
  expect(findChatPhoto('https://x/1', [{}, { attachment }])).toEqual({ url: 'https://x/1', fileName: 'beach.png', fileType: 'image/png' });
});

test('a GIF is named after its address', () => {
  expect(toChatPhoto('https://media.giphy.com/a/giphy.gif?cid=1')).toMatchObject({ fileName: 'giphy.gif', fileType: 'image/gif' });
  expect(toChatPhoto('https://x/sticker')).toMatchObject({ fileName: 'photo.jpg', fileType: 'image/jpeg' });
});
