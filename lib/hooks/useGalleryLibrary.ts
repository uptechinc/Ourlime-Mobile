import { useCallback, useEffect, useRef, useState } from 'react';
import { appendUnique } from '@/lib/helpers/galleryItems';
import { galleryLibraryService } from '@/lib/services/GalleryLibraryService';
import type { GalleryAlbum, GalleryMedia } from '@/lib/types/profileGallery';

type GalleryLibraryState = {
  media: GalleryMedia[];
  albums: GalleryAlbum[];
  mediaCursor: string | null;
  albumCursor: string | null;
  status: 'loading' | 'ready' | 'error';
};

const LOADING_STATE: GalleryLibraryState = { media: [], albums: [], mediaCursor: null, albumCursor: null, status: 'loading' };

/** A member's saved photos and albums, page by page. What is already shown stays when a reload fails. */
export function useGalleryLibrary(userId: string) {
  const [state, setState] = useState<GalleryLibraryState>(LOADING_STATE);
  const [loadingMore, setLoadingMore] = useState<'media' | 'albums' | null>(null);
  const requestRef = useRef(0);

  const reload = useCallback(async (): Promise<void> => {
    const request = ++requestRef.current;
    if (!userId) return;
    try {
      const { media, albums } = await galleryLibraryService.getLibrary(userId);
      if (requestRef.current !== request) return;
      setState({ media: media.items, albums: albums.items, mediaCursor: media.hasMore ? media.nextCursor : null, albumCursor: albums.hasMore ? albums.nextCursor : null, status: 'ready' });
    } catch (error: unknown) {
      console.error('[useGalleryLibrary.reload] Error:', error);
      if (requestRef.current === request) setState((current) => ({ ...current, status: 'error' }));
    }
  }, [userId]);

  useEffect(() => {
    setState(LOADING_STATE);
    void reload();
    return () => { requestRef.current += 1; };
  }, [reload]);

  const retry = useCallback((): void => {
    setState((current) => ({ ...current, status: 'loading' }));
    void reload();
  }, [reload]);

  /** Loads the next photos or albums. Throws when they cannot be loaded. */
  const loadMore = async (kind: 'media' | 'albums'): Promise<void> => {
    const cursor = kind === 'media' ? state.mediaCursor : state.albumCursor;
    if (!cursor || loadingMore) return;
    const request = requestRef.current;
    setLoadingMore(kind);
    try {
      if (kind === 'media') {
        const page = await galleryLibraryService.getMorePhotos(userId, cursor);
        if (requestRef.current === request) setState((current) => ({ ...current, media: appendUnique(current.media, page.items), mediaCursor: page.hasMore ? page.nextCursor : null }));
      } else {
        const page = await galleryLibraryService.getMoreAlbums(userId, cursor);
        if (requestRef.current === request) setState((current) => ({ ...current, albums: appendUnique(current.albums, page.items), albumCursor: page.hasMore ? page.nextCursor : null }));
      }
    } finally {
      setLoadingMore(null);
    }
  };

  return { ...state, loadingMore, reload, retry, loadMore };
}
