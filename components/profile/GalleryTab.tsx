import { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { AuthService } from '@/lib/services/AuthService';
import { useFeedQuery } from '@/lib/hooks/useFeedQuery';
import CachedImage from '@/components/ui/CachedImage';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { profileGalleryService } from '@/lib/services/ProfileGalleryService';
import PostPhotoViewer from '@/components/media/PostPhotoViewer';
import { useContentWidth } from '@/lib/hooks/useContentWidth';
import { getGalleryColumns, getGridTileWidth } from '@/lib/helpers/responsiveLayout';

type GalleryTabProps = { userId: string };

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

export default function GalleryTab({ userId }: GalleryTabProps) {
  const { colors } = useAppTheme();
  const contentWidth = useContentWidth();
  const tileSize = getGridTileWidth(contentWidth, getGalleryColumns(contentWidth), GALLERY_PADDING, GALLERY_GAP);
  const viewerId = authService.getCurrentUser()?.uid ?? userId;
  const { resource, refresh, loadMore } = useFeedQuery({ userId: viewerId, scope: 'home', filter: 'all', authorId: userId });
  const router = useRouter();
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const ownPosts = (resource.data?.posts ?? []).filter((post) => post.userId === userId);
  const mediaList = profileGalleryService.selectGalleryMedia(ownPosts);
  const mediaKey = (mediaItem: { id?: string; type: string; typeUrl: string }) => mediaItem.id || `${mediaItem.type}:${mediaItem.typeUrl}`;
  const photoUrls = mediaList.filter((mediaItem) => mediaItem.type === 'image').map((mediaItem) => mediaItem.typeUrl);
  // Videos open their post, where the player lives; photos open the full-screen viewer.
  const postIdByMedia = new Map<string, string>();
  ownPosts.forEach((post) => post.media.forEach((mediaItem) => { if (!postIdByMedia.has(mediaKey(mediaItem))) postIdByMedia.set(mediaKey(mediaItem), post.id); }));
  const handleOpenMedia = (mediaItem: (typeof mediaList)[number]) => {
    if (mediaItem.type === 'image') {
      setViewerIndex(Math.max(0, photoUrls.indexOf(mediaItem.typeUrl)));
      return;
    }
    const postId = postIdByMedia.get(mediaKey(mediaItem));
    if (postId) router.push({ pathname: '/post/[id]', params: { id: postId } });
  };

  if (!resource.data && !resource.error) {
    return (
      <View style={styles.galleryGrid} accessibilityLabel="Loading profile gallery">
        {GALLERY_SKELETON_ITEMS.map((skeletonId) => (
          <Skeleton key={skeletonId} width={tileSize} height={tileSize} borderRadius={12} />
        ))}
      </View>
    );
  }

  if (resource.error && mediaList.length === 0) {
    return (
      <View style={styles.centeredState}>
        <Text style={[styles.errorText, { color: colors.destructiveText }]}>{resource.error.message}</Text>
        <TouchableOpacity onPress={() => void refresh()} style={[styles.retryButton, { backgroundColor: colors.accent }]} accessibilityRole="button">
          <Text style={{ color: colors.onAccent, fontWeight: '700' }}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (mediaList.length === 0) {
    return (
      <View style={styles.centeredState}>
        <Ionicons name="images-outline" size={40} color={colors.icon} />
        <Text style={[styles.emptyText, { color: colors.mutedText }]}>No photos or videos shared yet</Text>
      </View>
    );
  }

  return (
    <View style={styles.galleryGrid}>
      {resource.error ? (
        <TouchableOpacity onPress={() => void refresh()} style={[styles.staleNotice, { backgroundColor: colors.control }]} accessibilityRole="button">
          <Text style={{ color: colors.secondaryText, fontSize: 12, fontWeight: '600' }}>Showing saved media. Tap to retry refresh.</Text>
        </TouchableOpacity>
      ) : null}
      {mediaList.map((mediaItem) => (
        <TouchableOpacity
          key={mediaKey(mediaItem)}
          activeOpacity={0.85}
          onPress={() => handleOpenMedia(mediaItem)}
          accessibilityRole="imagebutton"
          accessibilityLabel={mediaItem.type === 'video' ? 'Open video' : 'View photo full screen'}
          style={[styles.mediaTile, { width: tileSize, height: tileSize }]}
        >
          <CachedImage uri={mediaItem.typeUrl} style={styles.mediaImage} recyclingKey={mediaItem.id || mediaItem.typeUrl} />
          {mediaItem.type === 'video' ? (
            <View style={styles.videoBadge}>
              <Ionicons name="play" size={12} color="#ffffff" />
            </View>
          ) : null}
        </TouchableOpacity>
      ))}
      {resource.data?.hasMore ? (
        <TouchableOpacity onPress={() => void loadMore()} style={styles.loadMoreButton} accessibilityRole="button">
          <Text style={{ color: colors.accentText, fontWeight: '700' }}>Load more media</Text>
        </TouchableOpacity>
      ) : null}
      <PostPhotoViewer photos={photoUrls} initialIndex={viewerIndex} onClose={() => setViewerIndex(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  galleryGrid: { padding: GALLERY_PADDING, flexDirection: 'row', flexWrap: 'wrap', gap: GALLERY_GAP },
  centeredState: { paddingVertical: 40, paddingHorizontal: 24, alignItems: 'center' },
  errorText: { textAlign: 'center' },
  retryButton: { marginTop: 12, minHeight: 44, paddingHorizontal: 18, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  emptyText: { marginTop: 10, fontSize: 14, fontWeight: '500' },
  staleNotice: { width: '100%', minHeight: 40, paddingHorizontal: 12, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  mediaTile: { borderRadius: 12, overflow: 'hidden', backgroundColor: '#0f172a', position: 'relative' },
  mediaImage: { width: '100%', height: '100%' },
  videoBadge: { position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: 'rgba(0, 0, 0, 0.6)', justifyContent: 'center', alignItems: 'center' },
  loadMoreButton: { width: '100%', minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
