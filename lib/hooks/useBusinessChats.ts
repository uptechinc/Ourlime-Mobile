import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { countUnreadBusinessChats, listedBusinessChats, listenAgainDelay, type BusinessChat } from '@/lib/messaging/businessChats';
import { businessChatService } from '@/lib/services/BusinessChatService';

export type BusinessChatList = {
  chats: BusinessChat[];
  /** Chats with something new. */
  unreadChats: number;
  isLoading: boolean;
  hasError: boolean;
  reload: () => void;
};

type LoadedChats = { userId: string; chats: BusinessChat[] | null; hasError: boolean };

/** This member's chats with buyers and sellers, live. After an error it listens again by itself. */
export function useBusinessChats(userId: string): BusinessChatList {
  const [loaded, setLoaded] = useState<LoadedChats>({ userId: '', chats: null, hasError: false });
  const [attempt, setAttempt] = useState(0);

  const failures = useRef(0);

  useEffect(() => {
    if (!userId) return;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = businessChatService.subscribeToChats(
      userId,
      (chats) => {
        failures.current = 0;
        setLoaded({ userId, chats, hasError: false });
      },
      (error) => {
        console.warn('[useBusinessChats] Error:', error.message);
        setLoaded((current) => ({ userId, chats: current.userId === userId ? current.chats : null, hasError: true }));
        failures.current += 1;
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => setAttempt((count) => count + 1), listenAgainDelay(failures.current));
      },
    );
    return () => {
      clearTimeout(retryTimer);
      unsubscribe();
    };
  }, [attempt, userId]);

  const isCurrent = loaded.userId === userId;
  const saved = isCurrent ? loaded.chats : null;
  const chats = useMemo(() => listedBusinessChats(saved ?? []), [saved]);
  return {
    chats,
    unreadChats: countUnreadBusinessChats(chats),
    isLoading: Boolean(userId) && saved === null && !(isCurrent && loaded.hasError),
    hasError: isCurrent && loaded.hasError,
    reload: useCallback(() => {
      setLoaded((current) => ({ ...current, hasError: false }));
      setAttempt((count) => count + 1);
    }, []),
  };
}
