import { expect, test } from 'bun:test';
import {
  appendUnique, buildGalleryEntries, filterGalleryEntries, galleryDownloadFile, hasGalleryFilters, readAlbumItems, readGalleryAlbum, readGalleryMedia, readGalleryPage, toStorageFileName,
} from './galleryItems.ts';

const saved = (id, url, createdAt, extra = {}) => readGalleryMedia({ id, imageURL: url, createdAt, ...extra });
const post = (id, media, createdAt, caption = '') => ({ id, media, createdAt, caption });

test('reads a stored photo and a stored video', () => {
  expect(readGalleryMedia({ id: 'a', imageURL: 'u', typeOfImage: 'profile', createdAt: { seconds: 2 } }))
    .toEqual({ id: 'a', type: 'image', url: 'u', thumbnailUrl: '', fileName: '', kind: 'profile', createdAtMs: 2000 });
  expect(readGalleryMedia({ id: 'b', videoURL: 'v', thumbnailURL: 't' })).toMatchObject({ type: 'video', url: 'v', thumbnailUrl: 't', createdAtMs: null });
  expect(readGalleryMedia({ id: 'c' })).toBeNull();
  expect(readGalleryMedia(null)).toBeNull();
});

test('an album falls back to public and keeps its counts', () => {
  expect(readGalleryAlbum({ id: 'a', name: 'Trip', privacy: 'odd', imageCount: 3 })).toMatchObject({ name: 'Trip', privacy: 'public', itemCount: 3, coverUrl: '' });
  expect(readGalleryAlbum({ name: 'No id' })).toBeNull();
});

test('album rows without their picture are left out', () => {
  const items = readAlbumItems([{ id: 'r1', imageId: 'm1', imageData: { id: 'm1', imageURL: 'u' } }, { id: 'r2', imageId: 'm2' }]);
  expect(items.map((item) => [item.relationshipId, item.id])).toEqual([['r1', 'm1']]);
});

test('a page without a cursor has no more', () => {
  expect(readGalleryPage([{ id: 'a', imageURL: 'u' }, {}], { hasMore: true }, readGalleryMedia)).toMatchObject({ hasMore: false, nextCursor: null, items: [{ id: 'a' }] });
});

test('pages are joined without repeats', () => {
  expect(appendUnique([{ id: 'a' }], [{ id: 'a' }, { id: 'b' }])).toEqual([{ id: 'a' }, { id: 'b' }]);
});

test('saved photos and post media are one list, newest first, each file once', () => {
  const entries = buildGalleryEntries(
    [saved('m1', 'one', { seconds: 100 }), saved('m2', 'shared', { seconds: 50 })],
    [post('p1', [{ id: 'x', type: 'image', typeUrl: 'shared' }, { id: 'y', type: 'video', typeUrl: 'clip' }, { id: 'z', type: 'audio', typeUrl: 'no' }], new Date(200_000).toISOString())],
  );
  expect(entries.map((entry) => [entry.url, entry.mediaId, entry.postId])).toEqual([['clip', null, 'p1'], ['one', 'm1', null], ['shared', 'm2', 'p1']]);
});

test('filters by name and by whole days', () => {
  const day = (value) => new Date(2026, 4, value, 15).getTime();
  const entries = buildGalleryEntries([
    saved('a', '1', { seconds: day(1) / 1000 }, { fileName: 'Beach.jpg' }),
    saved('b', '2', { seconds: day(2) / 1000 }, { fileName: 'city.jpg' }),
    saved('c', '3', undefined, { fileName: 'beach-old.jpg' }),
  ], []);
  const ids = (filters) => filterGalleryEntries(entries, { search: '', from: null, to: null, ...filters }).map((entry) => entry.mediaId);
  expect(ids({})).toEqual(['b', 'a', 'c']);
  expect(ids({ search: ' BEACH ' })).toEqual(['a', 'c']);
  expect(ids({ from: new Date(2026, 4, 2, 23) })).toEqual(['b']);
  expect(ids({ to: new Date(2026, 4, 1, 1) })).toEqual(['a']);
  expect(hasGalleryFilters({ search: ' ', from: null, to: null })).toBe(false);
});

test('file names are safe in a storage path', () => {
  expect(toStorageFileName('my pic (1).jpg', 'x')).toBe('my_pic_1_.jpg');
  expect(toStorageFileName('../..', 'photo.jpg')).toBe('photo.jpg');
});

test('a download keeps its own file type', () => {
  expect(galleryDownloadFile({ type: 'image', url: 'https://x/o/gallery%2Fann%2Ftrip.PNG?alt=media' })).toEqual({ fileName: 'ourlime-photo.png', mimeType: 'image/png' });
  expect(galleryDownloadFile({ type: 'video', url: 'https://x/o/clip.mov?alt=media' })).toEqual({ fileName: 'ourlime-video.mov', mimeType: 'video/quicktime' });
  expect(galleryDownloadFile({ type: 'image', url: 'https://x/o/17000_ann?alt=media' })).toEqual({ fileName: 'ourlime-photo.jpg', mimeType: 'image/jpeg' });
});
