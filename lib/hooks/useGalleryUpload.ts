import { useRef, useState } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { toast } from 'sonner-native';
import { GALLERY_MAX_ITEMS } from '@/lib/helpers/galleryItems';
import { galleryLibraryService } from '@/lib/services/GalleryLibraryService';

export type GalleryUploadProgress = { done: number; total: number } | null;

/** Lets the member choose photos and videos and saves them to their gallery, and to an album when one is given. */
export function useGalleryUpload(userId: string, onUploaded: () => Promise<void> | void) {
  const [progress, setProgress] = useState<GalleryUploadProgress>(null);
  const busyRef = useRef(false);

  const upload = async (album?: { id: string; itemCount: number }): Promise<void> => {
    if (busyRef.current) return;
    const room = GALLERY_MAX_ITEMS - (album?.itemCount ?? 0);
    if (room <= 0) {
      toast.error(`An album can hold up to ${GALLERY_MAX_ITEMS} photos and videos.`);
      return;
    }
    busyRef.current = true;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        toast.error('Photo access is required to upload. You can enable it in device settings.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images', 'videos'], allowsMultipleSelection: true, selectionLimit: room, quality: 1 });
      // Some phones ignore selectionLimit.
      const assets = result.canceled ? [] : result.assets.slice(0, room);
      if (assets.length === 0) return;
      setProgress({ done: 0, total: assets.length });
      const { mediaIds, errors } = await galleryLibraryService.upload(userId, assets, (done) => setProgress({ done, total: assets.length }));
      if (errors.length > 0) toast.error(errors.length === 1 ? errors[0] : `${errors.length} files were not uploaded. ${errors[0]}`);
      if (mediaIds.length === 0) return;
      if (album) {
        try {
          await galleryLibraryService.addToAlbum(album.id, mediaIds);
        } catch (error: unknown) {
          console.error('[useGalleryUpload.upload] Error:', error);
          toast.error('Saved to your gallery, but not added to the album. You can add them with Add from gallery.');
          await onUploaded();
          return;
        }
      }
      toast.success(mediaIds.length === 1 ? '1 file uploaded' : `${mediaIds.length} files uploaded`);
      await onUploaded();
    } catch (error: unknown) {
      console.error('[useGalleryUpload.upload] Error:', error);
      toast.error('The upload did not work. Please try again.');
    } finally {
      busyRef.current = false;
      setProgress(null);
    }
  };

  return { upload, progress };
}
