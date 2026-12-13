import { useEffect, useRef, useState } from 'react';
import { Modal, Platform, ScrollView, Text, TouchableOpacity, View, useWindowDimensions } from 'react-native';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollViewProps } from 'react-native';
import type { ReactElement, RefObject } from 'react';
import { jsx as createNativeElement } from 'react/jsx-runtime';
import { initialWindowMetrics, useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import CachedImage from '@/components/ui/CachedImage';

type PostPhotoViewerProps = {
  /** Photo URLs of the post, in order. */
  photos: string[];
  /** The photo to open on, or null when the viewer is closed. */
  initialIndex: number | null;
  onClose: () => void;
};

type PagerScrollViewProps = ScrollViewProps & { scrollRef: RefObject<ScrollView | null> };

/** ScrollView made with the plain JSX runtime: NativeWind's wrapper drops ScrollView refs in this app. */
function PagerScrollView({ scrollRef, ...props }: PagerScrollViewProps) {
  return createNativeElement(ScrollView, { ...props, ref: scrollRef }) as ReactElement<ScrollViewProps>;
}

/**
 * Full-screen viewer for a post's photos: the whole photo on black (never cropped), swipe between photos,
 * pinch to zoom on iOS, and a close button. Opened by a single tap on a photo in the feed.
 */
export default function PostPhotoViewer({ photos, initialIndex, onClose }: PostPhotoViewerProps) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Inside an iOS modal the native safe-area view can measure 0, which put the close button under the clock where taps are lost.
  const topInset = Math.max(insets.top, initialWindowMetrics?.insets.top ?? 0, Platform.OS === 'ios' ? 20 : 0);
  const scrollRef = useRef<ScrollView>(null);
  const [index, setIndex] = useState(initialIndex ?? 0);
  const visible = initialIndex !== null && photos.length > 0;

  useEffect(() => {
    if (initialIndex === null) return;
    setIndex(initialIndex);
    // Wait a frame so the pager has its width before jumping to the tapped photo.
    const frame = requestAnimationFrame(() => scrollRef.current?.scrollTo({ x: initialIndex * width, animated: false }));
    return () => cancelAnimationFrame(frame);
  }, [initialIndex, width]);

  const handleMomentumEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setIndex(Math.round(event.nativeEvent.contentOffset.x / width));
  };

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent presentationStyle="overFullScreen" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#000000' }}>
        <PagerScrollView
          scrollRef={scrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={handleMomentumEnd}
          contentOffset={{ x: (initialIndex ?? 0) * width, y: 0 }}
        >
          {photos.map((photo, photoIndex) => (
            <ScrollView
              key={`${photo}-${photoIndex}`}
              style={{ width, height }}
              contentContainerStyle={{ width, height, alignItems: 'center', justifyContent: 'center' }}
              maximumZoomScale={4}
              minimumZoomScale={1}
              centerContent
              bouncesZoom
              showsHorizontalScrollIndicator={false}
              showsVerticalScrollIndicator={false}
            >
              <CachedImage
                uri={photo}
                contentFit="contain"
                style={{ width, height }}
                accessibilityLabel={`Photo ${photoIndex + 1} of ${photos.length}`}
              />
            </ScrollView>
          ))}
        </PagerScrollView>

        <View style={{ position: 'absolute', top: topInset + 8, left: 0, right: 0, zIndex: 10 }} pointerEvents="box-none">
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12 }} pointerEvents="box-none">
            {photos.length > 1 ? (
              <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: 'rgba(0,0,0,0.55)' }}>
                <Text style={{ color: '#ffffff', fontWeight: '700', fontSize: 13 }}>{`${index + 1} / ${photos.length}`}</Text>
              </View>
            ) : <View />}
            <TouchableOpacity
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close photo"
              hitSlop={16}
              style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.22)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.5)' }}
            >
              <X size={24} color="#ffffff" />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
