import { useState, useEffect, useRef } from 'react';
import { useIsFocused } from 'expo-router';
import {
  ScrollView,
  Text,
  View,
  Pressable,
  TouchableOpacity,
  Platform,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { Ionicons } from '@expo/vector-icons';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollViewProps } from 'react-native';
import type { ReactElement, RefObject } from 'react';
import { jsx as createNativeElement } from 'react/jsx-runtime';
import { usePlaybackInteraction } from '@/lib/hooks/usePlaybackInteraction';
import { PlaybackSeekBar } from '@/components/media/PlaybackSeekBar';
import CachedImage from '@/components/ui/CachedImage';
import { PlayfulFloatingHeart, type PlayfulFloatingHeartRef } from '@/components/ui/PlayfulFloatingHeart';
import { ensureMediaUrl } from '@/lib/helpers/mediaUrl';
import PostPhotoViewer from '@/components/media/PostPhotoViewer';
import PostVideoViewer, { type PostViewerVideo } from '@/components/media/PostVideoViewer';
import { FEED_BUFFER_OPTIONS, useFeedVideoRecovery } from '@/lib/hooks/useFeedVideoRecovery';
import { useFeedPlaybackHoldStore, useIsFeedPlaybackHeld } from '@/lib/store/useFeedPlaybackHoldStore';
import { useContentWidth } from '@/lib/hooks/useContentWidth';
import { useImageAspect } from '@/lib/hooks/useImageAspect';
import { getPostMediaHeight, getWholeImageHeight } from '@/lib/helpers/responsiveLayout';

type DisplayPostMedia = {
  id?: string;
  type: 'image' | 'video';
  typeUrl: string;
  thumbnailUrl?: string;
  trimStartSeconds?: number;
  trimEndSeconds?: number;
  durationSeconds?: number;
};

type ImageAndVideoPostSectionProps = {
  media: DisplayPostMedia[];
  /** True while this post is the one playing in the feed (the most visible post). */
  isParentVisible?: boolean;
  /** True for the playing post and its neighbours: their players load early so the first frame is ready on arrival. */
  shouldLoadVideo?: boolean;
  onLike?: () => void;
};

function ImagePostItem({
  url,
  id,
  onLike,
  onOpen,
  onAspect,
}: {
  url: string;
  id?: string;
  onLike?: () => void;
  /** Called with the photo's width divided by its height once it has loaded. */
  onAspect?: (aspect: number) => void;
  /** A single tap opens the photo full screen. */
  onOpen?: () => void;
}) {
  const heartRef = useRef<PlayfulFloatingHeartRef>(null);
  const lastTapRef = useRef<number>(0);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
  }, []);

  const handlePress = () => {
    const now = Date.now();
    const DOUBLE_TAP_DELAY = 320;
    if (now - lastTapRef.current < DOUBLE_TAP_DELAY) {
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = null;
      heartRef.current?.trigger();
      onLike?.();
      // A third quick tap starts a new double-tap instead of counting as another one.
      lastTapRef.current = 0;
      return;
    }
    lastTapRef.current = now;
    // A tap that is not followed by a second one opens the photo full screen.
    if (onOpen) {
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      singleTapTimerRef.current = setTimeout(() => {
        singleTapTimerRef.current = null;
        onOpen();
      }, DOUBLE_TAP_DELAY);
    }
  };

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="imagebutton"
      accessibilityLabel="Photo. Tap to view full screen, double tap to like"
      style={{ width: '100%', height: '100%', position: 'relative' }}
    >
      <CachedImage
        uri={url}
        style={{ width: '100%', height: '100%' }}
        recyclingKey={id ?? url}
        contentFit="contain"
        onAspect={onAspect}
      />
      <PlayfulFloatingHeart ref={heartRef} size={92} />
    </Pressable>
  );
}

function VideoPostItem({
  url,
  isActiveSlide,
  isParentVisible,
  onLike,
  onOpen,
  onSeekingChange,
  trimStartSeconds,
  trimEndSeconds,
}: {
  url: string;
  onSeekingChange: (seeking: boolean) => void;
  isActiveSlide: boolean;
  isParentVisible: boolean;
  onLike?: () => void;
  /** A single tap opens the video full screen, from where it has got to. */
  onOpen: (currentSeconds: number) => void;
  trimStartSeconds?: number;
  trimEndSeconds?: number;
}) {
  const heldRef = useRef(false);
  const touchStartRef = useRef({ x: 0, y: 0 });
  const [isMuted, setIsMuted] = useState(true);
  // Until the first frame is drawn the view stays the same black as the card (no thumbnail, no flash).
  const [hasFirstFrame, setHasFirstFrame] = useState(false);

  // Double tap state tracking
  const lastTapRef = useRef<number>(0);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const heartRef = useRef<PlayfulFloatingHeartRef>(null);

  // Paused while the composer or a full-screen viewer covers the feed.
  const isHeld = useIsFeedPlaybackHeld();
  const isInView = isActiveSlide && isParentVisible && !isHeld;
  // Created paused at the first frame (or the trim start); the effect below plays it once it's in view.
  const player = useVideoPlayer(url, (p) => {
    if (Platform.OS === 'android') {
      p.bufferOptions = FEED_BUFFER_OPTIONS;
    }
    p.loop = typeof trimEndSeconds !== 'number';
    p.muted = true;
    // Trimmed posts stop at trimEndSeconds via timeUpdate, which expo-video only emits when an interval is set.
    if (typeof trimEndSeconds === 'number') p.timeUpdateEventInterval = 0.25;
    if (typeof trimStartSeconds === 'number' && trimStartSeconds > 0) {
      p.currentTime = trimStartSeconds;
    }
    p.pause();
  });

  useEffect(() => {
    if (typeof trimEndSeconds !== 'number' || trimEndSeconds <= 0) return;
    const playAgain = () => {
      try {
        player.currentTime = trimStartSeconds ?? 0;
        player.play();
      } catch {
        // ignore
      }
    };
    const timeSubscription = player.addListener('timeUpdate', (event) => {
      if (event.currentTime >= trimEndSeconds) playAgain();
    });
    // When the chosen part runs to the very end, the video can finish before timeUpdate sees it.
    const endSubscription = player.addListener('playToEnd', playAgain);
    return () => {
      timeSubscription.remove();
      endSubscription.remove();
    };
  }, [player, trimStartSeconds, trimEndSeconds]);

  const { session, snapshot, refresh, isPlaybackActive } = usePlaybackInteraction(player, isInView);

  const toggleMute = () => {
    try {
      player.muted = !player.muted;
      setIsMuted(player.muted);
    } catch {
      // ignore
    }
  };

  // Plays while in view; pauses in place when it scrolls away so it resumes on return.
  const { isWaiting, hasFailed, retry } = useFeedVideoRecovery({
    player,
    url,
    shouldPlay: isPlaybackActive,
    hasFirstFrame,
    isSeeking: snapshot.status !== 'idle',
    startSeconds: trimStartSeconds,
  });
  useEffect(() => {
    try {
      if (isPlaybackActive) {
        player.play();
      } else {
        player.pause();
      }
    } catch {
      // Ignore calls on released native handles
    }
  }, [isPlaybackActive, player]);

  // NOTE: Clean up unmount without calling player.pause() directly on native C++ instance to avoid release rejection error
  useEffect(() => {
    return () => {
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
    };
  }, []);

  const handleOpen = () => {
    // The composer or another viewer opened since the tap: two at once would stack, and iOS shows only one.
    if (useFeedPlaybackHoldStore.getState().holders > 0) return;
    try {
      onOpen(player.currentTime);
    } catch {
      onOpen(trimStartSeconds ?? 0);
    }
  };

  const handlePress = () => {
    const now = Date.now();
    if (heldRef.current || session.snapshot().status !== 'idle') return;
    const DOUBLE_TAP_DELAY = 300;

    if (now - lastTapRef.current < DOUBLE_TAP_DELAY) {
      // Double tap detected!
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      heartRef.current?.trigger();
      onLike?.();
      // A third quick tap starts a new double-tap instead of counting as another one.
      lastTapRef.current = 0;
      return;
    } else {
      // A tap that is not followed by a second one opens the video full screen.
      singleTapTimerRef.current = setTimeout(() => {
        singleTapTimerRef.current = null;
        handleOpen();
      }, DOUBLE_TAP_DELAY);
    }
    lastTapRef.current = now;
  };

  const handlePressIn = () => {
    if (heldRef.current) return;
    heldRef.current = true;
    if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
    session.beginHold();
    refresh();
  };
  const handlePressOut = () => { session.endHold(); refresh(); };

  return (
    <View style={{ width: '100%', height: '100%', backgroundColor: '#000000', position: 'relative' }}>
      <VideoView
        player={player}
        style={{ width: '100%', height: '100%' }}
        nativeControls={false}
        surfaceType={Platform.OS === 'android' ? 'textureView' : undefined}
        onFirstFrameRender={() => setHasFirstFrame(true)}
      />
      {!hasFirstFrame ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#000000' }} />
      ) : null}
      {isWaiting ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color="rgba(255,255,255,0.7)" accessibilityLabel="Loading video" />
        </View>
      ) : null}

      {/* Main Touch Overlay for Single Tap, Double Tap, and Long Press 2x */}
      <Pressable
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 44 }}
        accessibilityRole="button"
        accessibilityLabel="Video. Tap to view full screen, double tap to like, hold for 2x speed"
        onPress={handlePress}
        onLongPress={handlePressIn}
        onPressOut={handlePressOut}
        delayLongPress={300}
        onTouchStart={(event) => {
          heldRef.current = false;
          touchStartRef.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY };
        }}
        onTouchMove={(event) => {
          if (Math.hypot(event.nativeEvent.pageX - touchStartRef.current.x, event.nativeEvent.pageY - touchStartRef.current.y) > 10) {
            heldRef.current = true;
            session.endHold();
            refresh();
          }
        }}
      >
        {/* Floating 2x Speed Indicator Overlay */}
        {snapshot.holding && (
          <View style={{
            position: 'absolute',
            top: 14,
            alignSelf: 'center',
            backgroundColor: 'rgba(0, 0, 0, 0.8)',
            paddingHorizontal: 14,
            paddingVertical: 6,
            borderRadius: 20,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            borderWidth: 1,
            borderColor: 'rgba(255, 255, 255, 0.2)',
          }}>
            <Ionicons name="play-forward" size={14} color="#10b981" />
            <Text style={{ color: '#ffffff', fontSize: 13, fontWeight: '800', letterSpacing: 0.5 }}>
              2x Speed
            </Text>
          </View>
        )}

        {/* Floating Heart Overlay on Double Tap */}
        <PlayfulFloatingHeart ref={heartRef} size={96} />
      </Pressable>

      {hasFailed ? (
        <View
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 24, backgroundColor: 'rgba(0, 0, 0, 0.8)' }}
        >
          <Ionicons name="alert-circle" size={32} color="#f87171" />
          <Text style={{ color: '#ffffff', textAlign: 'center' }}>This video could not be played.</Text>
          <TouchableOpacity
            onPress={retry}
            accessibilityRole="button"
            accessibilityLabel="Try again to play the video"
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 18, borderRadius: 22, backgroundColor: '#10b981' }}
          >
            <Text style={{ color: '#ffffff', fontWeight: '800' }}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Floating Mute / Unmute Button */}
      <TouchableOpacity
        onPress={toggleMute}
        accessibilityRole="button"
        accessibilityLabel={isMuted ? 'Unmute video' : 'Mute video'}
        style={{
          position: 'absolute',
          right: 12,
          bottom: 52,
          width: 36,
          height: 36,
          borderRadius: 18,
          backgroundColor: 'rgba(0, 0, 0, 0.65)',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 200,
          elevation: 20,
          borderWidth: 1,
          borderColor: 'rgba(255, 255, 255, 0.2)',
        }}
        activeOpacity={0.8}
      >
        <Ionicons name={isMuted ? 'volume-mute' : 'volume-high'} size={18} color="#ffffff" />
      </TouchableOpacity>

      <PlaybackSeekBar session={session} snapshot={snapshot} onChange={refresh} onSeekingChange={(seeking) => {
        if (seeking) {
          if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
          lastTapRef.current = 0;
        }
        onSeekingChange(seeking);
      }} />
    </View>
  );
}

type MediaScrollViewProps = ScrollViewProps & { scrollRef: RefObject<ScrollView | null> };

/**
 * The carousel's ScrollView, created with the plain JSX runtime: NativeWind's wrapper drops ScrollView refs in this
 * app, so the arrows' scrollTo did nothing and the counter changed while the photo stayed the same (same workaround as
 * the chat list and EHubScrollView).
 */
function MediaScrollView({ scrollRef, ...props }: MediaScrollViewProps) {
  return createNativeElement(ScrollView, { ...props, ref: scrollRef }) as ReactElement<ScrollViewProps>;
}

export default function ImageAndVideoPostSection({
  media,
  isParentVisible = false,
  shouldLoadVideo = true,
  onLike,
}: ImageAndVideoPostSectionProps) {
  const isScreenFocused = useIsFocused();
  const contentWidth = useContentWidth();
  const { height: windowHeight } = useWindowDimensions();
  const [activeIndex, setActiveIndex] = useState(0);
  const [mediaWidth, setMediaWidth] = useState(contentWidth);
  const [seeking, setSeeking] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [viewerVideo, setViewerVideo] = useState<PostViewerVideo | null>(null);
  // A post with one photo takes the photo's own shape. Several share one height, each shown whole inside it.
  const singlePhotoUrl = media.length === 1 && media[0].type === 'image' ? media[0].typeUrl : undefined;
  const { aspect: singlePhotoAspect, handleAspect } = useImageAspect(singlePhotoUrl);
  const mediaHeight = singlePhotoAspect
    ? getWholeImageHeight(mediaWidth, windowHeight, singlePhotoAspect)
    : getPostMediaHeight(mediaWidth, windowHeight);
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  // Rotating or resizing changes the slide width, which would leave the carousel between two slides.
  useEffect(() => {
    if (activeIndexRef.current > 0) scrollRef.current?.scrollTo({ x: activeIndexRef.current * mediaWidth, animated: false });
  }, [mediaWidth]);
  const photoUrls = media.filter((item) => item.type === 'image').map((item) => item.typeUrl);

  const handleOpenPhoto = (mediaIndex: number) => {
    // The viewer pages through photos only, so count the photos before the tapped one.
    const photoIndex = media.slice(0, mediaIndex).filter((item) => item.type === 'image').length;
    setViewerIndex(photoIndex);
  };

  const handleMomentumEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setActiveIndex(Math.round(event.nativeEvent.contentOffset.x / mediaWidth));
  };

  const handlePrevSlide = () => {
    if (activeIndex > 0) {
      const nextIndex = activeIndex - 1;
      scrollRef.current?.scrollTo({ x: nextIndex * mediaWidth, animated: true });
      setActiveIndex(nextIndex);
    }
  };

  const handleNextSlide = () => {
    if (activeIndex < media.length - 1) {
      const nextIndex = activeIndex + 1;
      scrollRef.current?.scrollTo({ x: nextIndex * mediaWidth, animated: true });
      setActiveIndex(nextIndex);
    }
  };

  return (
    <View onLayout={(event) => setMediaWidth(event.nativeEvent.layout.width)} style={{ borderRadius: 0, overflow: 'hidden', backgroundColor: '#111827', position: 'relative' }}>
      <MediaScrollView
        scrollRef={scrollRef}
        horizontal
        scrollEnabled={!seeking}
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={handleMomentumEnd}
      >
        {media.map((item, index) => (
          <View
            key={item.id ?? `${item.typeUrl}-${index}`}
            style={{ width: mediaWidth, height: mediaHeight, backgroundColor: '#111827' }}
          >
            {item.type === 'video' && shouldLoadVideo && index === activeIndex ? (
              <VideoPostItem
                key={item.typeUrl}
                url={ensureMediaUrl(item.typeUrl)}
                isActiveSlide={index === activeIndex}
                isParentVisible={Boolean(isParentVisible) && isScreenFocused}
                onLike={onLike}
                onOpen={(currentSeconds) => setViewerVideo({
                  url: item.typeUrl,
                  startSeconds: currentSeconds,
                  trimStartSeconds: item.trimStartSeconds,
                  trimEndSeconds: item.trimEndSeconds,
                })}
                onSeekingChange={setSeeking}
                trimStartSeconds={item.trimStartSeconds}
                trimEndSeconds={item.trimEndSeconds}
              />
            ) : item.type === 'video' ? (
              // Not loaded yet (far from view): plain black, so the video appears from its first frame, not a cover.
              <View style={{ flex: 1, backgroundColor: '#000000' }} />
            ) : item.type === 'image' ? (
              <ImagePostItem
                url={item.typeUrl}
                id={item.id}
                onLike={onLike}
                onOpen={() => handleOpenPhoto(index)}
                onAspect={singlePhotoUrl ? handleAspect : undefined}
              />
            ) : null}
          </View>
        ))}
      </MediaScrollView>

      {/* Left Arrow Button */}
      {media.length > 1 && activeIndex > 0 ? (
        <TouchableOpacity
          onPress={handlePrevSlide}
          style={{
            position: 'absolute',
            left: 10,
            top: '46%',
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: 'rgba(0, 0, 0, 0.55)',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 30,
          }}
          activeOpacity={0.8}
        >
          <Ionicons name="chevron-back" size={20} color="#ffffff" />
        </TouchableOpacity>
      ) : null}

      {/* Right Arrow Button */}
      {media.length > 1 && activeIndex < media.length - 1 ? (
        <TouchableOpacity
          onPress={handleNextSlide}
          style={{
            position: 'absolute',
            right: 10,
            top: '46%',
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: 'rgba(0, 0, 0, 0.55)',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 30,
          }}
          activeOpacity={0.8}
        >
          <Ionicons name="chevron-forward" size={20} color="#ffffff" />
        </TouchableOpacity>
      ) : null}

      {media.length > 1 ? (
        <View style={{
          position: 'absolute',
          right: 10,
          top: 10,
          paddingHorizontal: 9,
          paddingVertical: 5,
          borderRadius: 12,
          backgroundColor: '#111827b3',
          zIndex: 30,
        }}>
          <Text style={{ color: '#ffffff', fontSize: 12, fontWeight: '700' }}>
            {activeIndex + 1}/{media.length}
          </Text>
        </View>
      ) : null}

      {photoUrls.length > 0 ? (
        <PostPhotoViewer photos={photoUrls} initialIndex={viewerIndex} onClose={() => setViewerIndex(null)} />
      ) : null}
      {photoUrls.length < media.length ? <PostVideoViewer video={viewerVideo} onClose={() => setViewerVideo(null)} /> : null}
    </View>
  );
}
