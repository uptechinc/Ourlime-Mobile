import { useEffect, useRef } from 'react';

/**
 * Runs the latest `save` when the component goes away. A text box that is removed never reports a blur, so what was
 * typed before a tap on Close or Back would be lost without a word.
 */
export function useSaveOnLeave(save: () => void): void {
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => () => latest.current(), []);
}
