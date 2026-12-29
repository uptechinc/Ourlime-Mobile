import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

// iOS ignores a modal presented while another one is still closing.
const SWITCH_DELAY_MS = Platform.OS === 'ios' ? 400 : 0;

type Sheets<TSheet extends string> = {
  sheet: TSheet | null;
  /** Opens a sheet. When one is open it closes first, then the next one appears. */
  openSheet: (sheet: TSheet) => void;
  closeSheet: () => void;
};

/** One sheet or dialog at a time on a screen. */
export function useSheets<TSheet extends string>(): Sheets<TSheet> {
  const [sheet, setSheet] = useState<TSheet | null>(null);
  const current = useRef<TSheet | null>(null);
  const closedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((next: TSheet | null) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (current.current !== null && next !== current.current) closedAt.current = Date.now();
    current.current = next;
    setSheet(next);
  }, []);

  const openSheet = useCallback((next: TSheet) => {
    if (current.current !== null) show(null);
    const wait = closedAt.current + SWITCH_DELAY_MS - Date.now();
    if (wait <= 0) show(next);
    else timer.current = setTimeout(() => show(next), wait);
  }, [show]);
  const closeSheet = useCallback(() => show(null), [show]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  return { sheet, openSheet, closeSheet };
}
