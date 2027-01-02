import type { ImagePickerAsset } from 'expo-image-picker';
import { File } from 'expo-file-system';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import {
  GALLERY_MAX_FILE_BYTES,
  readAlbumItems,
  readGalleryAlbum,
  readGalleryMedia,
  readGalleryPage,
  toStorageFileName,
} from '@/lib/helpers/galleryItems';
import type { GalleryAlbum, GalleryAlbumInput, GalleryAlbumItem, GalleryMedia, GalleryPage } from '@/lib/types/profileGallery';
import { apiService, ApiServiceError, type ApiRequestOptions } from './ApiService';
import { limeThumbnailService } from './LimeThumbnailService';
import { PostMediaService } from './PostMediaService';

const GALLERY_PATH = '/api/profile/gallery';
const MAX_PHOTO_EDGE = 2048;
/** Types every phone and browser can show; anything else (HEIC) is saved as JPEG first. */
const KEPT_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

type GalleryResponse = { success?: boolean; error?: string; data?: unknown };
type PreparedFile = { uri: string; mimeType: string; fileSize: number; fileName: string };
export type GalleryUploadResult = { mediaIds: string[]; errors: string[] };

/** A problem with one chosen file, in words the member can act on. */
class GalleryFileError extends Error {}

const postMediaService = PostMediaService.getInstance();
const readField = (data: unknown, key: string): unknown =>
  typeof data === 'object' && data !== null ? (data as Record<string, unknown>)[key] : undefined;
const readId = (data: unknown, key: string): string => {
  const id = readField(data, key);
  if (typeof id !== 'string' || !id) throw new Error('The gallery sent an unexpected answer. Please try again.');
  return id;
};

/** The member's saved photos and albums, through the website's gallery API, which checks who may see and change them. */
export class GalleryLibraryService {
  private static instance: GalleryLibraryService;

  private constructor() {}

  public static getInstance(): GalleryLibraryService {
    if (!GalleryLibraryService.instance) GalleryLibraryService.instance = new GalleryLibraryService();
    return GalleryLibraryService.instance;
  }

  public async getLibrary(userId: string): Promise<{ media: GalleryPage<GalleryMedia>; albums: GalleryPage<GalleryAlbum> }> {
    const data = await this.send({ userId });
    const pagination = readField(data, 'pagination');
    return {
      media: readGalleryPage(readField(data, 'media'), readField(pagination, 'media'), readGalleryMedia),
      albums: readGalleryPage(readField(data, 'albums'), readField(pagination, 'albums'), readGalleryAlbum),
    };
  }

  public async getMorePhotos(userId: string, cursor: string): Promise<GalleryPage<GalleryMedia>> {
    const data = await this.send({ userId, section: 'media', mediaCursor: cursor });
    return readGalleryPage(readField(data, 'media'), readField(readField(data, 'pagination'), 'media'), readGalleryMedia);
  }

  public async getMoreAlbums(userId: string, cursor: string): Promise<GalleryPage<GalleryAlbum>> {
    const data = await this.send({ userId, section: 'albums', albumCursor: cursor });
    return readGalleryPage(readField(data, 'albums'), readField(readField(data, 'pagination'), 'albums'), readGalleryAlbum);
  }

  public async getAlbumItems(albumId: string): Promise<GalleryAlbumItem[]> {
    return readAlbumItems(await this.send({ albumId }));
  }

  public async createAlbum(userId: string, album: GalleryAlbumInput): Promise<string> {
    return readId(await this.send({}, { method: 'POST', body: { action: 'createAlbum', userId, albumData: album } }), 'albumId');
  }

  public async updateAlbum(albumId: string, album: GalleryAlbumInput): Promise<void> {
    await this.send({}, { method: 'PUT', body: { albumId, data: album } });
  }

  public async deleteAlbum(albumId: string): Promise<void> {
    await this.send({ albumId }, { method: 'DELETE' });
  }

  public async addToAlbum(albumId: string, mediaIds: string[]): Promise<void> {
    await this.send({}, { method: 'POST', body: { action: 'addToAlbum', albumId, mediaIds } });
  }

  public async removeFromAlbum(albumId: string, relationshipIds: string[]): Promise<void> {
    if (relationshipIds.length === 0) return;
    await this.send({ albumId, relationshipIds: relationshipIds.join(',') }, { method: 'DELETE' });
  }

  public async setAlbumCover(albumId: string, mediaId: string): Promise<void> {
    await this.send({}, { method: 'POST', body: { action: 'setAlbumCover', albumId, imageId: mediaId } });
  }

  /** Names of the member's own albums that use this photo. */
  public async getAlbumNamesUsing(mediaId: string): Promise<string[]> {
    const names = readField(await this.send({ checkUsage: 'true', mediaId }), 'albumNames');
    return Array.isArray(names) ? names.filter((name): name is string => typeof name === 'string') : [];
  }

  /** Deletes the photo from the gallery and from every album. */
  public async deleteMedia(mediaId: string): Promise<void> {
    await this.send({ mediaId, force: 'true' }, { method: 'DELETE' });
  }

  /** Uploads the files one after another. A file that fails is reported in `errors`; the others are still saved. */
  public async upload(userId: string, assets: ImagePickerAsset[], onProgress?: (done: number) => void): Promise<GalleryUploadResult> {
    const mediaIds: string[] = [];
    const errors: string[] = [];
    for (const [index, asset] of assets.entries()) {
      try {
        mediaIds.push(await this.uploadOne(userId, asset, index));
      } catch (error: unknown) {
        console.error('[GalleryLibraryService.upload] Error:', error);
        errors.push(error instanceof GalleryFileError ? error.message : `${asset.fileName || 'A file'} could not be uploaded.`);
      }
      onProgress?.(index + 1);
    }
    return { mediaIds, errors };
  }

  private async uploadOne(userId: string, asset: ImagePickerAsset, index: number): Promise<string> {
    const isVideo = asset.type === 'video';
    const file = isVideo ? this.prepareVideo(asset) : await this.preparePhoto(asset);
    const baseName = `gallery_${Date.now()}_${index}`;
    const storagePath = `users/${userId}/gallery/${baseName}_${file.fileName}`;
    const thumbnailPath = `users/${userId}/gallery/${baseName}_cover.jpg`;
    const savedPaths: string[] = [];
    try {
      const url = await postMediaService.uploadMediaItem({ uri: file.uri, storagePath, mimeType: file.mimeType, fileSize: file.fileSize });
      savedPaths.push(storagePath);
      const thumbnailUrl = isVideo ? await this.uploadVideoCover(file.uri, (asset.duration ?? 0) / 1000, thumbnailPath) : '';
      if (thumbnailUrl) savedPaths.push(thumbnailPath);
      const data = await this.send({}, {
        method: 'POST',
        body: {
          action: 'uploadMedia',
          mediaData: {
            userId,
            [isVideo ? 'videoURL' : 'imageURL']: url,
            mediaURL: url,
            ...(thumbnailUrl ? { thumbnailURL: thumbnailUrl } : {}),
            mediaType: isVideo ? 'video' : 'image',
            fileName: `${baseName}_${file.fileName}`,
            fileSize: file.fileSize,
            mimeType: file.mimeType,
          },
        },
      });
      return readId(data, 'mediaId');
    } catch (error: unknown) {
      if (savedPaths.length > 0) await postMediaService.cleanup(savedPaths);
      throw error;
    }
  }

  private async uploadVideoCover(videoUri: string, durationSeconds: number, storagePath: string): Promise<string> {
    try {
      const uri = await limeThumbnailService.createThumbnail(videoUri, durationSeconds || 1);
      return await postMediaService.uploadMediaItem({ uri, storagePath, mimeType: 'image/jpeg', fileSize: new File(uri).size ?? 0 });
    } catch (error: unknown) {
      // The video is still usable: the app makes its own picture of it.
      console.error('[GalleryLibraryService.uploadVideoCover] Error:', error);
      return '';
    }
  }

  private prepareVideo(asset: ImagePickerAsset): PreparedFile {
    const fileSize = new File(asset.uri).size ?? asset.fileSize ?? 0;
    if (fileSize >= GALLERY_MAX_FILE_BYTES) throw new GalleryFileError(`${asset.fileName || 'A video'} is too big. Gallery videos can be up to 5 MB.`);
    return { uri: asset.uri, mimeType: asset.mimeType || 'video/mp4', fileSize, fileName: toStorageFileName(asset.fileName ?? '', 'video.mp4') };
  }

  private async preparePhoto(asset: ImagePickerAsset): Promise<PreparedFile> {
    const fileSize = new File(asset.uri).size ?? asset.fileSize ?? 0;
    const mimeType = asset.mimeType ?? '';
    const fileName = toStorageFileName(asset.fileName ?? '', 'photo.jpg');
    if (fileSize > 0 && fileSize < GALLERY_MAX_FILE_BYTES && KEPT_IMAGE_TYPES.has(mimeType)) return { uri: asset.uri, mimeType, fileSize, fileName };
    const isLarge = Math.max(asset.width, asset.height) > MAX_PHOTO_EDGE;
    const resize = asset.width >= asset.height ? { width: MAX_PHOTO_EDGE } : { height: MAX_PHOTO_EDGE };
    const result = await manipulateAsync(asset.uri, isLarge ? [{ resize }] : [], { compress: 0.82, format: SaveFormat.JPEG });
    const newSize = new File(result.uri).size ?? 0;
    if (newSize >= GALLERY_MAX_FILE_BYTES) throw new GalleryFileError(`${asset.fileName || 'A photo'} is too big. Gallery photos can be up to 5 MB.`);
    return { uri: result.uri, mimeType: 'image/jpeg', fileSize: newSize, fileName: `${fileName.replace(/\.[^.]+$/, '') || 'photo'}.jpg` };
  }

  /** Calls the gallery API and returns its data. It answers some problems with 200 and `success: false`, which throw here too. */
  private async send(params: Record<string, string>, options: Pick<ApiRequestOptions, 'method' | 'body'> = {}): Promise<unknown> {
    const search = new URLSearchParams(params).toString();
    const response = await apiService.request<GalleryResponse>(search ? `${GALLERY_PATH}?${search}` : GALLERY_PATH, {
      ...options,
      authenticated: true,
      availabilityImpact: 'request-only',
      timeoutMs: 20_000,
    });
    if (response.success !== true) throw new ApiServiceError(response.error || 'The gallery could not be reached. Please try again.', 400);
    return response.data;
  }
}

export const galleryLibraryService = GalleryLibraryService.getInstance();
