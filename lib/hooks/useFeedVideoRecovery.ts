import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useEventListener } from 'expo';
import type { BufferOptions, VideoPlayer } from 'expo-video';
import { nextFeedVideoStep } from '@/lib/posts/feedVideoWatch';

const CHECK_EVERY_MS = 500;
const SHOW_WAITING_AFTER_MS = 1000;

/** Small on purpose: several feed players are loaded at once and Android memory is tight. */
export const FEED_BUFFER_OPTIONS: BufferOptions = {
  preferredForwardBufferDuration: 3,
  minBufferForPlayback: 0.5,
  maxBufferBytes: 4 * 1024 * 1024,
  prioritizeTimeOverSizeThreshold: false,
};

type FeedVideoRecoveryOptions = {
  player: VideoPlayer;
  url: string;
  shouldPlay: boolean;
  hasFirstFrame: boolean;
  /** True while the seek bar is being dragged: the video stands still on purpose. */
  isSeeking: boolean;
  startSeconds?: number;
};

/** Watches a feed video that should be playing: reports waiting, gives it more buffer once, and reports failure. */
export function useFeedVideoRecovery({ player, url, shouldPlay, hasFirstFrame, isSeeking, startSeconds }: FeedVideoRecoveryOptions) {
  const [isStalled, setIsStalled] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const waitedMsRef = useRef(0);
  const canRelaxBufferRef = useRef(Platform.OS === 'android');
  const latestRef = useRef({ shouldPlay, hasFirstFrame, isSeeking });
  latestRef.current = { shouldPlay, hasFirstFrame, isSeeking };

  const reload = useCallback(async () => {
    try {
      const resumeAt = player.currentTime || startSeconds || 0;
      await player.replaceAsync(url);
      if (resumeAt > 0) player.currentTime = resumeAt;
      if (latestRef.current.shouldPlay) player.play();
    } catch (error: unknown) {
      console.warn('[useFeedVideoRecovery] Error:', error instanceof Error ? error.message : String(error));
      setHasFailed(true);
    }
  }, [player, startSeconds, url]);

  /** Files that keep sound and picture far apart need more than the small buffer. A new size only counts after a reload. */
  const relaxBuffer = useCallback(() => {
    canRelaxBufferRef.current = false;
    try {
      player.bufferOptions = { ...FEED_BUFFER_OPTIONS, maxBufferBytes: 0 };
    } catch {
      return; // The player was released.
    }
    void reload();
  }, [player, reload]);

  useEventListener(player, 'statusChange', ({ status, error }) => {
    if (status !== 'error') return;
    console.warn('[useFeedVideoRecovery] Error:', error?.message ?? 'Playback failed');
    if (canRelaxBufferRef.current) relaxBuffer();
    else setHasFailed(true);
  });

  useEffect(() => {
    waitedMsRef.current = 0;
    setIsStalled(false);
    if (!shouldPlay) return;
    let lastTime = -1;
    const timer = setInterval(() => {
      try {
        const latest = latestRef.current;
        const time = player.currentTime;
        const hasMoved = lastTime >= 0 && time !== lastTime;
        lastTime = time;
        // Standing still for a good reason: finished, or paused by the system (a call or another app's sound).
        const isAtEnd = player.duration > 0 && time >= player.duration - 0.25;
        const isPausedElsewhere = player.status === 'readyToPlay' && !player.playing;
        if (latest.isSeeking || (latest.hasFirstFrame && (hasMoved || isAtEnd || isPausedElsewhere))) {
          waitedMsRef.current = 0;
          setIsStalled(false);
          if (hasMoved) setHasFailed(false);
          return;
        }
        waitedMsRef.current += CHECK_EVERY_MS;
        setIsStalled(waitedMsRef.current >= SHOW_WAITING_AFTER_MS);
        const step = nextFeedVideoStep(waitedMsRef.current, canRelaxBufferRef.current);
        if (step === 'relaxBuffer') relaxBuffer();
        if (step === 'fail') setHasFailed(true);
      } catch {
        // The player was released.
      }
    }, CHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [player, relaxBuffer, shouldPlay]);

  const retry = () => {
    waitedMsRef.current = 0;
    setHasFailed(false);
    void reload();
  };

  return { isWaiting: shouldPlay && !hasFailed && (!hasFirstFrame || isStalled), hasFailed, retry };
}
