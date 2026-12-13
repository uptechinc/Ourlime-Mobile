import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import CachedImage from '@/components/ui/CachedImage';
import PostPhotoViewer from '@/components/media/PostPhotoViewer';
import { profileMediaService, type ProfileCover } from '@/lib/services/ProfileMediaService';

type CoverCarouselProps = {
  userId: string;
  /** Cover from the profile document, shown until the cover set loads (and when it cannot be read). */
  fallbackUrl?: string;
  height: number;
  /** True when the covers must not open full screen (for example, the viewer is blocked by this user). */
  disabled?: boolean;
};

const DEFAULT_GRADIENT = ['#059669', '#10b981', '#34d399'] as const;

/** Colours of a website CSS gradient ("linear-gradient(135deg, #a, #b)"), or the default when none can be read. */
function gradientColors(gradient: string | null): readonly [string, string, ...string[]] {
  const found = gradient?.match(/#[0-9a-f]{3,8}\b|rgba?\([^)]*\)/gi) ?? [];
  const [first, second, ...rest] = found;
  return first && second ? [first, second, ...rest] : DEFAULT_GRADIENT;
}

/**
 * The profile cover on the app: a swipeable set of up to 10 photos with dots, the website gradient, or the default
 * gradient. No auto-advance. Reloads when this device changes the user's covers.
 */
export default function CoverCarousel({ userId, fallbackUrl, height, disabled = false }: CoverCarouselProps) {
  const [covers, setCovers] = useState<ProfileCover[] | null>(null);
  const [gradient, setGradient] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const load = useCallback(async (): Promise<void> => {
    if (!userId) return;
    try {
      const result = await profileMediaService.listCovers(userId);
      setCovers(result.covers);
      setGradient(result.gradient);
      setIndex(0);
    } catch (error: unknown) {
      console.error('[CoverCarousel.load] Error:', error);
      setCovers(null);
    }
  }, [userId]);

  useEffect(() => {
    void load();
    return profileMediaService.subscribeCoverChanges((changedUserId) => {
      if (changedUserId === userId) void load();
    });
  }, [load, userId]);

  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);
  const onScrollEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (width > 0) setIndex(Math.round(event.nativeEvent.contentOffset.x / width));
  };

  const shown: ProfileCover[] = covers ?? (fallbackUrl ? [{ id: 'fallback', imageUrl: fallbackUrl }] : []);
  const showGradient = shown.length === 0;

  return (
    <View onLayout={onLayout} style={{ height, width: '100%' }} accessibilityLabel={shown.length > 1 ? `Cover photos, ${index + 1} of ${shown.length}` : 'Cover photo'}>
      {showGradient ? (
        <LinearGradient colors={gradientColors(gradient)} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: '100%', height: '100%' }} />
      ) : width > 0 ? (
        <FlatList
          data={shown}
          keyExtractor={(cover) => cover.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          scrollEnabled={shown.length > 1}
          onMomentumScrollEnd={onScrollEnd}
          getItemLayout={(_, itemIndex) => ({ length: width, offset: width * itemIndex, index: itemIndex })}
          renderItem={({ item, index: itemIndex }) => (
            <Pressable
              onPress={() => setViewerIndex(itemIndex)}
              disabled={disabled}
              accessibilityRole="imagebutton"
              accessibilityLabel="View cover photo full screen"
            >
              <CachedImage uri={item.imageUrl} recyclingKey={`cover-${userId}-${item.id}`} style={{ width, height }} />
            </Pressable>
          )}
        />
      ) : null}
      {showGradient ? null : (
        <PostPhotoViewer photos={shown.map((cover) => cover.imageUrl)} initialIndex={disabled ? null : viewerIndex} onClose={() => setViewerIndex(null)} />
      )}
      {shown.length > 1 ? (
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 10, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
          {shown.map((cover, dotIndex) => (
            <View
              key={cover.id}
              style={{ height: 6, width: dotIndex === index ? 16 : 6, borderRadius: 3, backgroundColor: dotIndex === index ? '#ffffff' : 'rgba(255,255,255,0.6)' }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
