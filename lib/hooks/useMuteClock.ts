import { useEffect, useState } from 'react';
import { nextMuteEnd } from '@/lib/messaging/muteState';

// setTimeout takes at most a 32-bit delay (about 24 days); a longer wait is taken in steps.
const MAX_TIMER_MS = 2_000_000_000;

/** The time to compare mutes with. The caller redraws when the next timed mute ends, so its icon goes away by itself. */
export function useMuteClock(mutes: readonly (number | null | undefined)[]): number {
  const [, setTick] = useState(0);
  const now = Date.now();
  const end = nextMuteEnd(mutes, now);

  useEffect(() => {
    if (end === null) return;
    let timer: ReturnType<typeof setTimeout>;
    const wait = (): void => {
      const left = end - Date.now();
      timer = setTimeout(() => (left > MAX_TIMER_MS ? wait() : setTick((tick) => tick + 1)), Math.min(Math.max(left, 0) + 50, MAX_TIMER_MS));
    };
    wait();
    return () => clearTimeout(timer);
  }, [end]);

  return now;
}
