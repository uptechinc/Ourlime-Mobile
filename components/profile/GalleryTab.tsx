import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AuthService } from '@/lib/services/AuthService';
import { useFeedQuery } from '@/lib/hooks/useFeedQuery';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { toast } from 'sonner-native';
import GalleryAlbumFormSheet from '@/components/profile/gallery/GalleryAlbumFormSheet';
import GalleryAlbumSheet from '@/components/profile/gallery/GalleryAlbumSheet';
import GalleryAlbumStrip from '@/components/profile/gallery/GalleryAlbumStrip';
import GalleryFilterBar, { NO_GALLERY_FILTERS } from '@/components/profile/gallery/GalleryFilterBar';
import GalleryMediaViewer from '@/components/profile/gallery/GalleryMediaViewer';
import GalleryTile from '@/components/profile/gallery/GalleryTile';
import { buildGalleryEntries, filterGalleryEntries, hasGalleryFilters } from '@/lib/helpers/galleryItems';
import { useGalleryLibrary } from '@/lib/hooks/useGalleryLibrary';
import { useGalleryUpload } from '@/lib/hooks/useGalleryUpload';
import { galleryLibraryService } from '@/lib/services/GalleryLibraryService';
import { afterModalClose } from '@/lib/utils/afterModalClose';
import type { GalleryAlbum, GalleryFilters } from '@/lib/types/profileGallery';
import { useContentWidth } from '@/lib/hooks/useContentWidth';
import { getGalleryColumns, getGridTileWidth } from '@/lib/helpers/responsiveLayout';

type GalleryTabProps = {
  userId: string;
  /** Changes when the profile is pulled to refresh. */
  refreshKey?: number;
};

const GALLERY_PADDING = 16;
const GALLERY_GAP = 8;
const GALLERY_SKELETON_ITEMS = [
  'gallery-skeleton-1',
  'gallery-skeleton-2',
  'gallery-skeleton-3',
  'gallery-skeleton-4',
  'gallery-skeleton-5',
  'gallery-skeleton-6',
] as const;
const authService = AuthService.getInstance();

/** A member's albums, and their saved photos together with the photos and videos of their posts. */
export default function GalleryTab({ userId, refreshKey = 0 }: GalleryTabProps) {
  const { colors } = useAppTheme();
  const contentWidth = useContentWidth();
  const tileSize = getGridTileWidth(contentWidth, getGalleryColumns(contentWidth), GALLERY_PADDING, GALLERY_GAP);
  const viewerId = authService.getCurrentUser()?.uid ?? userId;
  const { resource, refresh, loadMore } = useFeedQuery({ userId: viewerId, scope: 'home', filter: 'all', authorId: userId });
  const router = useRouter();
  const isOwner = viewerId === userId;
  const library = useGalleryLibrary(userId);
  const { reload: reloadLibrary } = library;
  const { upload, progress } = useGalleryUpload(userId, reloadLibrary);
  const [filters, setFilters] = useState<GalleryFilters>(NO_GALLERY_FILTERS);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [openAlbum, setOpenAlbum] = useState<GalleryAlbum | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const shownRefreshKey = useRef(refreshKey);

  useEffect(() => {
    if (shownRefreshKey.current === refreshKey) return;
    shownRefreshKey.current = refreshKey;
    void reloadLibrary();
  }, [refreshKey, reloadLibrary]);

  // The open album follows the list, so a new name or cover shows at once.
  const currentAlbum = openAlbum ? library.albums.find((album) => album.id === openAlbum.id) ?? openAlbum : null;
  const ownPosts = (resource.data?.posts ?? []).filter((post) => post.userId === userId);
  const entries = buildGalleryEntries(library.media, ownPosts);
  const shownEntries = filterGalleryEntries(entries, filters);
  const isLoading = (!resource.data && !resource.error) || library.status === 'loading';
  const hasMore = Boolean(resource.data?.hasMore) || library.mediaCursor !== null;

  const handleLoadMoreLibrary = async (kind: 'media' | 'albums'): Promise<void> => {
    try {
      await library.loadMore(kind);
    } catch (error: unknown) {
      console.error('[GalleryTab.handleLoadMoreLibrary] Error:', error);
      toast.error('More could not be loaded. Please try again.');
    }
  };
  const handleLoadMore = async (): Promise<void> => {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      await Promise.all([resource.data?.hasMore ? loadMore() : undefined, handleLoadMoreLibrary('media')]);
    } catch (error: unknown) {
      console.error('[GalleryTab.handleLoadMore] Error:', error);
    } finally {
      setLoadingMore(false);
    }
  };
  const handleRetry = (): void => {
    if (resource.error) void refresh();
    if (library.status === 'error') library.retry();
  };

  return (
    <View>
      <GalleryAlbumStrip
        albums={library.albums}
        isOwner={isOwner && library.status !== 'error'}
        hasMore={library.albumCursor !== null}
        isLoadingMore={library.loadingMore === 'albums'}
        onLoadMore={() => void handleLoadMoreLibrary('albums')}
        onOpen={(albumId) => setOpenAlbum(library.albums.find((album) => album.id === albumId) ?? null)}
        onCreate={() => setCreateOpen(true)}
      />

      <View style={styles.toolbar}>
        <View style={styles.titleRow}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Photos and videos</Text>
          {isOwner ? (
            <TouchableOpacity onPress={() => void upload()} disabled={progress !== null} accessibilityRole="button" accessibilityLabel="Upload photos or videos to your gallery" accessibilityState={{ busy: progress !== null, disabled: progress !== null }} style={[styles.uploadButton, { backgroundColor: colors.accent, opacity: progress ? 0.7 : 1 }]}>
              {progress ? <ActivityIndicator size="small" color={colors.onAccent} /> : <Ionicons name="cloud-upload-outline" size={16} color={colors.onAccent} />}
              <Text style={{ color: colors.onAccent, fontWeight: '800', fontSize: 13 }}>{progress ? `${Math.min(progress.done + 1, progress.total)} of ${progress.total}` : 'Upload'}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {entries.length > 0 ? <GalleryFilterBar filters={filters} onChange={setFilters} /> : null}
        {resource.error || library.status === 'error' ? (
          <TouchableOpacity onPress={handleRetry} style={[styles.staleNotice, { backgroundColor: colors.control }]} accessibilityRole="button">
            <Text style={{ color: colors.secondaryText, fontSize: 12, fontWeight: '600', textAlign: 'center' }}>{resource.error ? (resource.data ? 'Showing saved media. Tap to retry refresh.' : 'Photos and videos from posts could not be loaded. Tap to retry.') : 'Albums and saved photos could not be loaded. Tap to retry.'}</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {shownEntries.length === 0 ? (
        isLoading ? (
          <View style={styles.galleryGrid} accessibilityLabel="Loading profile gallery">
            {GALLERY_SKELETON_ITEMS.map((skeletonId) => <Skeleton key={skeletonId} width={tileSize} height={tileSize} borderRadius={12} />)}
          </View>
        ) : entries.length === 0 && (resource.error || library.status === 'error') ? null : (
          <View style={styles.centeredState}>
            <Ionicons name="images-outline" size={40} color={colors.icon} />
            <Text style={[styles.emptyText, { color: colors.mutedText }]}>{entries.length > 0 && hasGalleryFilters(filters) ? 'No photos or videos match' : 'No photos or videos shared yet'}</Text>
          </View>
        )
      ) : (
        <View style={styles.galleryGrid}>
          {shownEntries.map((entry, index) => (
            <GalleryTile key={entry.key} entry={entry} size={tileSize} onPress={() => setViewerIndex(index)} accessibilityLabel={entry.type === 'video' ? 'Open video' : 'View photo full screen'} />
          ))}
        </View>
      )}
      {hasMore ? (
        <TouchableOpacity onPress={() => void handleLoadMore()} disabled={loadingMore} style={styles.loadMoreButton} accessibilityRole="button" accessibilityState={{ busy: loadingMore }}>
          {loadingMore ? <ActivityIndicator color={colors.accent} /> : <Text style={{ color: colors.accentText, fontWeight: '700' }}>Load more media</Text>}
        </TouchableOpacity>
      ) : null}

      <GalleryMediaViewer
        entries={shownEntries}
        initialIndex={viewerIndex}
        onClose={() => setViewerIndex(null)}
        onOpenPost={(postId) => router.push({ pathname: '/post/[id]', params: { id: postId } })}
        onDeleted={isOwner ? () => void reloadLibrary() : undefined}
      />
      <GalleryAlbumSheet
        album={currentAlbum}
        ownerId={userId}
        isOwner={isOwner}
        savedMedia={library.media}
        hasMoreMedia={library.mediaCursor !== null}
        isLoadingMedia={library.loadingMore === 'media'}
        onLoadMoreMedia={() => void handleLoadMoreLibrary('media')}
        onChanged={reloadLibrary}
        onClose={() => setOpenAlbum(null)}
      />
      <GalleryAlbumFormSheet
        visible={createOpen}
        initialValues={null}
        onClose={() => setCreateOpen(false)}
        onSubmit={async (values) => {
          const albumId = await galleryLibraryService.createAlbum(userId, values);
          void reloadLibrary();
          // The new album opens, ready for its first photos.
          afterModalClose(() => setOpenAlbum({ id: albumId, ...values, coverImageId: '', coverUrl: '', itemCount: 0 }));
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  toolbar: { paddingHorizontal: GALLERY_PADDING, paddingTop: 20, gap: 12 },
  titleRow: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { flex: 1, fontSize: 16, fontWeight: '800' },
  uploadButton: { minHeight: 40, paddingHorizontal: 14, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 6 },
  galleryGrid: { padding: GALLERY_PADDING, flexDirection: 'row', flexWrap: 'wrap', gap: GALLERY_GAP },
  centeredState: { paddingVertical: 40, paddingHorizontal: 24, alignItems: 'center' },
  emptyText: { marginTop: 10, fontSize: 14, fontWeight: '500' },
  staleNotice: { width: '100%', minHeight: 40, paddingHorizontal: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  loadMoreButton: { width: '100%', minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
