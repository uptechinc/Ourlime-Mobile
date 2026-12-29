import { useEffect, useState } from 'react';
import { useTypingPings } from '@/lib/hooks/useTypingPings';
import { typingIndicatorService } from '@/lib/services/TypingIndicatorService';
import { serverClockService } from '@/lib/services/ServerClockService';

/** Re-send "typing" at most this often while keys are pressed. */
const TYPING_PING_INTERVAL_MS = 3_000;
/** Without a fresh ping for this long (counted from when it arrived), the person is no longer shown typing. */
const TYPING_STALE_MS = 7_000;
/** A ping this old when it arrives is a leftover (the sender's app closed mid-typing), not live typing. */
const TYPING_LEFTOVER_MS = 30_000;

const sendTyping = (chatId: string, isTyping: boolean): Promise<void> => typingIndicatorService.setTyping(chatId, isTyping);

type TypingIndicatorResult = {
  isPeerTyping: boolean;
  /** Call with the composer text on every change. */
  notifyTyping: (text: string) => void;
  /** Call when a message is sent or the composer is cleared. */
  stopTyping: () => void;
};

/** WhatsApp-style "typing…": sends throttled pings while the viewer types and follows the other person's pings. */
export function useTypingIndicator(chatId: string, peerId: string): TypingIndicatorResult {
  const [peerTypingAtMs, setPeerTypingAtMs] = useState<number | null>(null);
  const [isPeerTyping, setIsPeerTyping] = useState(false);
  const { notifyTyping, stopTyping } = useTypingPings(chatId, sendTyping, TYPING_PING_INTERVAL_MS);

  // Follow the other person's pings.
  useEffect(() => {
    if (!chatId || !peerId) return;
    setPeerTypingAtMs(null);
    return typingIndicatorService.subscribe(chatId, peerId, setPeerTypingAtMs);
  }, [chatId, peerId]);

  // Hide once their latest ping goes stale, so a closed app never leaves "typing…" stuck on. Freshness counts
  // from when the ping arrived (not the sender's clock), so slow networks and clock differences don't hide it.
  useEffect(() => {
    if (peerTypingAtMs === null || serverClockService.nowSync() - peerTypingAtMs > TYPING_LEFTOVER_MS) {
      setIsPeerTyping(false);
      return;
    }
    setIsPeerTyping(true);
    const timer = setTimeout(() => setIsPeerTyping(false), TYPING_STALE_MS);
    return () => clearTimeout(timer);
  }, [peerTypingAtMs]);

  return { isPeerTyping, notifyTyping, stopTyping };
}
