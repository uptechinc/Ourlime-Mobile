import { useCallback, useEffect, useMemo, useState } from 'react';
import { businessTimeline, type BusinessChat } from '@/lib/messaging/businessChats';
import type { FullMessage } from '@/lib/messaging/MessagingService';
import { businessChatService, type BusinessChatUpdate } from '@/lib/services/BusinessChatService';

const PAGE_SIZE = 50;

export type BusinessConversation = {
  chat: BusinessChat | null;
  /** Oldest first, with the ones still being sent. */
  messages: FullMessage[];
  isLoading: boolean;
  hasError: boolean;
  hasOlder: boolean;
  isLoadingOlder: boolean;
  loadOlder: () => void;
  reload: () => void;
  addMessage: (message: FullMessage) => void;
  removeMessage: (messageId: string) => void;
};

/** One chat between a buyer and a seller, live. Keep the component keyed by chat: nothing here is carried over. */
export function useBusinessChat(chatId: string, userId: string): BusinessConversation {
  const [update, setUpdate] = useState<BusinessChatUpdate | null>(null);
  const [local, setLocal] = useState<FullMessage[]>([]);
  const [hasError, setHasError] = useState(false);
  const [messageLimit, setMessageLimit] = useState(PAGE_SIZE);
  const [loadedLimit, setLoadedLimit] = useState(0);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!chatId || !userId) return;
    return businessChatService.subscribeToChat(chatId, userId, messageLimit, (next) => {
      setUpdate(next);
      setLoadedLimit(messageLimit);
      setHasError(false);
    }, () => setHasError(true));
  }, [attempt, chatId, messageLimit, userId]);

  const isLoadingOlder = update !== null && loadedLimit < messageLimit && !hasError;
  const hasOlder = update?.hasOlder ?? false;
  return {
    chat: update?.chat ?? null,
    messages: useMemo(() => businessTimeline(update?.messages ?? [], local, userId, update?.chat?.clearedAt ?? 0), [local, update, userId]),
    isLoading: update === null && !hasError,
    hasError,
    hasOlder,
    isLoadingOlder,
    loadOlder: useCallback(() => { if (hasOlder && !isLoadingOlder) setMessageLimit((count) => count + PAGE_SIZE); }, [hasOlder, isLoadingOlder]),
    reload: useCallback(() => {
      setHasError(false);
      setAttempt((count) => count + 1);
    }, []),
    addMessage: useCallback((message: FullMessage) => setLocal((current) => [...current.filter((item) => item.id !== message.id), message]), []),
    removeMessage: useCallback((messageId: string) => setLocal((current) => current.filter((item) => item.id !== messageId)), []),
  };
}
