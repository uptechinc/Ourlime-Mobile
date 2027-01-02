import type { PostItem } from '../services/PostService';
import type {
  GalleryAlbum,
  GalleryAlbumItem,
  GalleryAlbumPrivacy,
  GalleryEntry,
  GalleryFilters,
  GalleryMedia,
  GalleryPage,
} from '../types/profileGallery';
import { toMillis } from './listSort';

/** Same limits as the website's gallery (lib/constants/galleryMedia.ts). */
export const GALLERY_MAX_ITEMS = 20;
export const GALLERY_MAX_FILE_BYTES = 5 * 1024 * 1024;

export const GALLERY_PRIVACY_LABELS: Record<GalleryAlbumPrivacy, string> = {
  public: 'Everyone',
  friends: 'Friends only',
  private: 'Only me',
};

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord => typeof value === 'object' && value !== null && !Array.isArray(value);
const readText = (value: unknown): string => (typeof value === 'string' ? value : '');
const firstText = (...values: unknown[]): string => values.map(readText).find(Boolean) ?? '';

const readDate = (value: unknown): number | null => {
  const ms = toMillis(value);
  return typeof ms === 'number' && Number.isFinite(ms) && ms > 0 ? ms : null;
};

export function readGalleryMedia(value: unknown): GalleryMedia | null {
  if (!isRecord(value)) return null;
  const id = readText(value.id);
  const type = value.mediaType === 'video' || (!value.imageURL && Boolean(value.videoURL)) ? 'video' : 'image';
  const url = type === 'video' ? firstText(value.videoURL, value.mediaURL) : firstText(value.imageURL, value.mediaURL, value.displayURL);
  if (!id || !url) return null;
  return {
    id,
    type,
    url,
    // The server stores the video's own link here when no cover was made.
    thumbnailUrl: type === 'video' && value.thumbnailURL !== url ? readText(value.thumbnailURL) : '',
    fileName: readText(value.fileName),
    kind: readText(value.typeOfImage),
    createdAtMs: readDate(value.createdAt) ?? readDate(value.uploadedAt),
  };
}

export function readGalleryAlbum(value: unknown): GalleryAlbum | null {
  if (!isRecord(value)) return null;
  const id = readText(value.id);
  if (!id) return null;
  return {
    id,
    name: readText(value.name) || 'Album',
    description: readText(value.description),
    privacy: value.privacy === 'friends' || value.privacy === 'private' ? value.privacy : 'public',
    coverImageId: readText(value.coverImageId),
    coverUrl: readText(value.coverImage),
    itemCount: typeof value.imageCount === 'number' ? value.imageCount : 0,
  };
}

/** Album rows whose picture was deleted are left out. */
export function readAlbumItems(value: unknown): GalleryAlbumItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row: unknown): GalleryAlbumItem[] => {
    if (!isRecord(row) || !isRecord(row.imageData)) return [];
    const relationshipId = readText(row.id);
    const media = readGalleryMedia({ mediaType: row.mediaType, ...row.imageData, id: readText(row.imageData.id) || readText(row.imageId) });
    return relationshipId && media ? [{ ...media, relationshipId }] : [];
  });
}

export function readGalleryPage<Item>(items: unknown, page: unknown, read: (value: unknown) => Item | null): GalleryPage<Item> {
  const nextCursor = isRecord(page) ? readText(page.nextCursor) || null : null;
  return {
    items: (Array.isArray(items) ? items : []).map(read).filter((item): item is Item & NonNullable<Item> => item !== null),
    nextCursor,
    hasMore: isRecord(page) && page.hasMore === true && nextCursor !== null,
  };
}

/** Adds a page to a list without repeating items already in it. */
export function appendUnique<Item extends { id: string }>(current: Item[], added: Item[]): Item[] {
  const known = new Set(current.map((item) => item.id));
  return [...current, ...added.filter((item) => !known.has(item.id))];
}

export const toMediaEntry = (media: GalleryMedia): GalleryEntry => ({
  key: `gallery:${media.id}`,
  type: media.type,
  url: media.url,
  thumbnailUrl: media.thumbnailUrl,
  searchText: `${media.fileName} ${media.kind}`.trim(),
  createdAtMs: media.createdAtMs,
  mediaId: media.id,
  postId: null,
});

/** The member's saved photos and the media of their posts as one list, newest first; a file in both is shown once. */
export function buildGalleryEntries(savedMedia: GalleryMedia[], posts: PostItem[]): GalleryEntry[] {
  const byUrl = new Map<string, GalleryEntry>();
  for (const media of savedMedia) if (!byUrl.has(media.url)) byUrl.set(media.url, toMediaEntry(media));
  for (const post of posts) {
    for (const media of post.media) {
      if ((media.type !== 'image' && media.type !== 'video') || !media.typeUrl) continue;
      const known = byUrl.get(media.typeUrl);
      if (known) {
        if (!known.postId) byUrl.set(media.typeUrl, { ...known, postId: post.id, searchText: `${known.searchText} ${post.caption ?? ''}`.trim() });
        continue;
      }
      byUrl.set(media.typeUrl, {
        key: `post:${media.id || media.typeUrl}`,
        type: media.type,
        url: media.typeUrl,
        thumbnailUrl: media.type === 'video' ? media.thumbnailUrl ?? '' : '',
        searchText: `${media.fileName ?? ''} ${post.caption ?? ''}`.trim(),
        createdAtMs: readDate(post.createdAt),
        mediaId: null,
        postId: post.id,
      });
    }
  }
  return [...byUrl.values()].sort((left, right) => (right.createdAtMs ?? 0) - (left.createdAtMs ?? 0));
}

export const hasGalleryFilters = (filters: GalleryFilters): boolean => Boolean(filters.search.trim() || filters.from || filters.to);

/** The chosen days count in full, like on the website; an item without a date is left out while a date is chosen. */
export function filterGalleryEntries(entries: GalleryEntry[], filters: GalleryFilters): GalleryEntry[] {
  const search = filters.search.trim().toLowerCase();
  const fromMs = filters.from ? new Date(filters.from).setHours(0, 0, 0, 0) : null;
  const toMs = filters.to ? new Date(filters.to).setHours(23, 59, 59, 999) : null;
  return entries.filter((entry) => {
    if (search && !entry.searchText.toLowerCase().includes(search)) return false;
    if (fromMs === null && toMs === null) return true;
    if (entry.createdAtMs === null) return false;
    return (fromMs === null || entry.createdAtMs >= fromMs) && (toMs === null || entry.createdAtMs <= toMs);
  });
}

const TYPE_OF_ENDING: { [type in GalleryEntry['type']]: { [ending: string]: string } } = {
  image: { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif' },
  video: { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' },
};

/** The name and type a downloaded item is saved under, from its link; a link that does not say is a JPEG or MP4. */
export function galleryDownloadFile({ type, url }: Pick<GalleryEntry, 'type' | 'url'>): { fileName: string; mimeType: string } {
  const named = /\.([a-z0-9]+)$/i.exec(url.split(/[?#]/)[0])?.[1].toLowerCase() ?? '';
  const ending = typeof TYPE_OF_ENDING[type][named] === 'string' ? named : type === 'video' ? 'mp4' : 'jpg';
  return { fileName: `ourlime-${type === 'video' ? 'video' : 'photo'}.${ending}`, mimeType: TYPE_OF_ENDING[type][ending] };
}

/** A file name that is safe in a Storage path. */
export function toStorageFileName(fileName: string, fallback: string): string {
  return fileName.trim().replace(/[^\w.-]+/g, '_').replace(/^[._]+/, '').slice(-80) || fallback;
}
