import { useEffect } from 'react';
import { create } from 'zustand';

type FeedPlaybackHoldState = {
  holders: number;
  /** Stops feed videos. Call the returned function to let go; calling it again does nothing. */
  hold: () => () => void;
};

/** Counts the screens that cover the feed (composer, full-screen viewers), so feed videos pause under them. */
export const useFeedPlaybackHoldStore = create<FeedPlaybackHoldState>((set) => ({
  holders: 0,
  hold: () => {
    let isHolding = true;
    set((state) => ({ holders: state.holders + 1 }));
    return () => {
      if (!isHolding) return;
      isHolding = false;
      set((state) => ({ holders: state.holders - 1 }));
    };
  },
}));

/** Pauses feed videos while `isActive`; lets go when it turns false or the component unmounts. */
export function useHoldFeedPlayback(isActive: boolean): void {
  const hold = useFeedPlaybackHoldStore((state) => state.hold);
  useEffect(() => (isActive ? hold() : undefined), [hold, isActive]);
}

export const useIsFeedPlaybackHeld = (): boolean => useFeedPlaybackHoldStore((state) => state.holders > 0);
