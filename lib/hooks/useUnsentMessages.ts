import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { ChatOutbox } from '@/lib/hooks/useChatSender';
import type { UnsentEntry, UnsentMessageStore } from '@/lib/services/UnsentMessageStore';

type SendableContent = Parameters<ChatOutbox<{ id?: string }, object>['keep']>[1];

/** What waits in one chat, live, and the outbox its sender fills. */
export function useUnsentMessages<TMessage extends { id?: string; localState?: 'pending' | 'failed' }, TContent extends SendableContent>(store: UnsentMessageStore<TMessage, TContent>, userId: string, chatId: string): { unsent: readonly UnsentEntry<TMessage, TContent>[]; outbox: ChatOutbox<TMessage, TContent> } {
  const subscribe = useCallback((listener: () => void) => store.subscribe(userId, chatId, listener), [chatId, store, userId]);
  const unsent = useSyncExternalStore(subscribe, () => store.list(userId, chatId));
  useEffect(() => { if (userId && chatId) void store.load(userId, chatId); }, [chatId, store, userId]);
  const outbox = useMemo((): ChatOutbox<TMessage, TContent> => ({
    keep: (message, content, localFile) => store.keep(userId, chatId, { message, content, ...(localFile ? { localFile } : {}) }),
    drop: (messageId) => store.drop(userId, chatId, [messageId]),
    find: (messageId) => store.list(userId, chatId).find(({ message }) => message.id === messageId),
  }), [chatId, store, userId]);
  return { unsent, outbox };
}
