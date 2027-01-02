import { useEffect, useMemo, useState } from 'react';
import type { FullMessage } from '@/lib/messaging/MessagingService';
import { mergeStarred } from '@/lib/messaging/starredMessages';
import { directChatService } from '@/lib/services/DirectChatService';

/** Older starred messages that are looked up when the list opens. */
const LOOKUP_LIMIT = 100;

type Lookup = { chatId: string; found: FullMessage[]; clearedAt: number | null; isDone: boolean };
type StarredOptions = { viewerId: string; chatId: string; messages: readonly FullMessage[]; starredIds: ReadonlySet<string>; isOpen: boolean };

/** The starred messages of a 1:1 chat, oldest first, also those further back than what is loaded. */
export function useStarredDirectMessages({ viewerId, chatId, messages, starredIds, isOpen }: StarredOptions): { starred: FullMessage[]; isLoading: boolean } {
  const [lookup, setLookup] = useState<Lookup>({ chatId: '', found: [], clearedAt: null, isDone: false });

  useEffect(() => {
    if (!isOpen || !viewerId || !chatId) return;
    let isCurrent = true;
    setLookup({ chatId, found: [], clearedAt: null, isDone: false });
    const loadedIds = new Set(messages.map((message) => message.id));
    const missingIds = [...starredIds].filter((messageId) => !loadedIds.has(messageId)).slice(0, LOOKUP_LIMIT);
    // One message that cannot be read must not hide the others.
    void Promise.all(missingIds.map((messageId) => directChatService.loadMessage(chatId, messageId).catch((error: unknown) => {
      console.warn('[useStarredDirectMessages] Error:', error instanceof Error ? error.message : 'starred message not loaded');
      return null;
    }))).then((results) => {
      if (isCurrent) setLookup((current) => ({ ...current, found: results.filter((message) => message !== null), isDone: true }));
    });
    const unsubscribe = directChatService.subscribeToPins(chatId, viewerId, ({ clearedAt }) => setLookup((current) => ({ ...current, clearedAt })));
    return () => { isCurrent = false; unsubscribe(); };
    // Looked up once per opening: later stars are of messages that are loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatId, isOpen, viewerId]);

  const starred = useMemo(() => {
    const isSameChat = lookup.chatId === chatId;
    return mergeStarred({ found: isSameChat ? lookup.found : [], clearedAt: isSameChat ? lookup.clearedAt : null, messages, starredIds, viewerId });
  }, [chatId, lookup, messages, starredIds, viewerId]);

  return { starred, isLoading: isOpen && !(lookup.isDone && lookup.chatId === chatId) };
}
