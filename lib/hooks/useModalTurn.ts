import { useLayoutEffect, useState } from 'react';
import { MODAL_CLOSE_MS } from '@/lib/utils/afterModalClose';
import { modalTurns } from '@/lib/utils/modalTurns';

/** Without an animation an iPhone needs a moment, not the whole slide. */
const UNANIMATED_CLOSE_MS = 100;

/**
 * Whether a Modal that wants to be visible may open now. An iPhone cannot open a Modal while another one is still
 * leaving the screen: the new one would never appear. So a Modal that follows another (a menu and then its dialog, a
 * question and then its result) waits until that one is gone. Android never waits.
 */
export function useModalTurn(isWanted: boolean, isAnimated: boolean): boolean {
  const isWaiting = MODAL_CLOSE_MS > 0;
  const [hasTurn, setHasTurn] = useState(false);
  // A layout effect, because React runs the clean-up of a Modal that closes before the layout effect of one that opens.
  useLayoutEffect(() => {
    if (!isWaiting || !isWanted) return undefined;
    let isOpen = false;
    const open = (): void => {
      isOpen = true;
      setHasTurn(true);
    };
    const waitMs = modalTurns.waitMs(Date.now());
    const timer = waitMs > 0 ? setTimeout(open, waitMs) : null;
    if (!timer) open();
    return () => {
      if (timer) clearTimeout(timer);
      if (isOpen) modalTurns.closed(Date.now(), isAnimated ? MODAL_CLOSE_MS : UNANIMATED_CLOSE_MS);
      setHasTurn(false);
    };
  }, [isAnimated, isWaiting, isWanted]);
  return isWanted && (!isWaiting || hasTurn);
}
