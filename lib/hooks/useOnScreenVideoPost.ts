import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefCallback } from 'react';
import { useWindowDimensions, type View } from 'react-native';
import { useIsFocused } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { hasVideo, pickOnScreenPostId, type MediaFrame } from '@/lib/posts/activeFeedPost';
import type { PostItem } from '@/lib/services/PostService';

const MEASURE_EVERY_MS = 500;
const TAB_BAR_HEIGHT = 56;

/**
 * For posts laid out in a plain scroll view (profile tabs, Community pages), which does not report what is visible: measures the
 * videos while the screen is open, so only the one on screen plays and only its neighbours load.
 */
export function useOnScreenVideoPost(posts: PostItem[]) {
  const isFocused = useIsFocused();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const screenTop = insets.top;
  const screenBottom = height - insets.bottom - TAB_BAR_HEIGHT;
  const viewsRef = useRef(new Map<string, View>());
  const refCallbacksRef = useRef(new Map<string, RefCallback<View>>());
  const [playingPostId, setPlayingPostId] = useState<string | null>(null);
  // The last one that played: its neighbours stay loaded while nothing plays between two videos.
  const [lastPlayedPostId, setLastPlayedPostId] = useState<string | null>(null);
  const videoPosts = posts.filter(hasVideo);
  const hasVideos = videoPosts.length > 0;

  useEffect(() => {
    if (!isFocused || !hasVideos) {
      setPlayingPostId(null);
      return;
    }
    let isActive = true;
    const choose = (frames: MediaFrame[]) => {
      if (isActive) setPlayingPostId((current) => pickOnScreenPostId(frames, screenTop, screenBottom, current));
    };
    const measure = () => {
      const views = [...viewsRef.current];
      const frames: MediaFrame[] = [];
      if (views.length === 0) choose(frames);
      views.forEach(([postId, view]) => view.measureInWindow((_x, top, _width, mediaHeight) => {
        frames.push({ postId, top, height: mediaHeight });
        if (frames.length === views.length) choose(frames);
      }));
    };
    measure();
    const timer = setInterval(measure, MEASURE_EVERY_MS);
    return () => {
      isActive = false;
      clearInterval(timer);
    };
  }, [hasVideos, isFocused, screenBottom, screenTop]);

  useEffect(() => {
    if (playingPostId) setLastPlayedPostId(playingPostId);
  }, [playingPostId]);

  /** The same function for the same post every time, so the memoised cards do not render again. */
  const getMediaRef = useCallback((post: PostItem): RefCallback<View> | undefined => {
    if (!hasVideo(post)) return undefined;
    const existing = refCallbacksRef.current.get(post.id);
    if (existing) return existing;
    const refCallback: RefCallback<View> = (view) => {
      if (view) viewsRef.current.set(post.id, view);
      else viewsRef.current.delete(post.id);
    };
    refCallbacksRef.current.set(post.id, refCallback);
    return refCallback;
  }, []);

  const centerIndex = Math.max(0, videoPosts.findIndex((post) => post.id === (playingPostId ?? lastPlayedPostId)));
  const loadedPostIds = new Set(videoPosts.slice(Math.max(0, centerIndex - 1), centerIndex + 2).map((post) => post.id));

  return { playingPostId, loadedPostIds, getMediaRef };
}
