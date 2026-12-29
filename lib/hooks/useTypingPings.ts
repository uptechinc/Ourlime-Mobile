import { useCallback, useEffect, useRef } from 'react';

/** No keystrokes for this long means the person stopped typing. */
const TYPING_IDLE_MS = 4_000;

type TypingPings = {
  /** Call with the composer text on every change. */
  notifyTyping: (text: string) => void;
  /** Call when a message is sent or the composer is cleared. */
  stopTyping: () => void;
};

/** Says "typing" at most every `pingEveryMs` while keys are pressed, and "stopped" once. `setTyping` must never throw. */
export function useTypingPings(chatId: string, setTyping: (chatId: string, isTyping: boolean) => Promise<void>, pingEveryMs: number): TypingPings {
  const lastPingAtRef = useRef(0);
  const isTypingRef = useRef(false);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopTyping = useCallback(() => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (!isTypingRef.current) return;
    isTypingRef.current = false;
    lastPingAtRef.current = 0;
    void setTyping(chatId, false);
  }, [chatId, setTyping]);

  const notifyTyping = useCallback((text: string) => {
    if (!chatId) return;
    if (!text.trim()) {
      stopTyping();
      return;
    }
    const now = Date.now();
    if (!isTypingRef.current || now - lastPingAtRef.current >= pingEveryMs) {
      isTypingRef.current = true;
      lastPingAtRef.current = now;
      void setTyping(chatId, true);
    }
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    idleTimerRef.current = setTimeout(stopTyping, TYPING_IDLE_MS);
  }, [chatId, pingEveryMs, setTyping, stopTyping]);

  // Leaving the chat clears our own typing state.
  useEffect(() => stopTyping, [stopTyping]);

  return { notifyTyping, stopTyping };
}
