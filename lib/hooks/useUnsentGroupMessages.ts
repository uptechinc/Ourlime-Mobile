import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import type { ChatOutbox } from '@/lib/hooks/useChatSender';
import type { GroupOutgoingContent } from '@/lib/hooks/useGroupChatSender';
import { isGroupMessageVisible, mergeGroupMessages, type GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { unsentGroupMessageService } from '@/lib/services/UnsentGroupMessageService';

type UnsentOptions = {
  chatId: string;
  userId: string;
  /** The loaded messages, oldest first. */
  loaded: GroupTimelineMessage[];
  isLive: boolean;
  hasOlder: boolean;
  /** null while it is not known yet. */
  clearedAt: number | null;
};

type UnsentGroupMessages = { messages: GroupTimelineMessage[]; outbox: ChatOutbox<GroupTimelineMessage, GroupOutgoingContent> };

/** The loaded messages together with the ones this person could not send, also from an earlier visit. */
export function useUnsentGroupMessages({ chatId, userId, loaded, isLive, hasOlder, clearedAt }: UnsentOptions): UnsentGroupMessages {
  const subscribe = useCallback((listener: () => void) => unsentGroupMessageService.subscribe(userId, chatId, listener), [chatId, userId]);
  const unsent = useSyncExternalStore(subscribe, () => unsentGroupMessageService.list(userId, chatId));
  useEffect(() => { void unsentGroupMessageService.load(userId, chatId); }, [chatId, userId]);

  // The message did arrive (its answer was lost), or the chat was cleared since.
  useEffect(() => {
    if (unsent.length === 0 || clearedAt === null) return;
    const arrived = new Set(loaded.filter((message) => !message.localState).map((message) => message.id));
    const done = unsent.filter(({ message }) => arrived.has(message.id) || message.timestamp <= clearedAt).map(({ message }) => message.id);
    if (done.length > 0) unsentGroupMessageService.drop(userId, chatId, done);
  }, [chatId, clearedAt, loaded, unsent, userId]);

  const messages = useMemo(() => {
    if (unsent.length === 0 || !isLive || clearedAt === null) return loaded;
    // One from before the loaded part waits until that part is loaded.
    const from = hasOlder && loaded.length > 0 ? loaded[0].timestamp : 0;
    const shown = unsent.map(({ message }) => message).filter((message) => message.timestamp >= from && isGroupMessageVisible(message, userId, clearedAt));
    return shown.length > 0 ? mergeGroupMessages(loaded, shown) : loaded;
  }, [clearedAt, hasOlder, isLive, loaded, unsent, userId]);

  const outbox = useMemo((): ChatOutbox<GroupTimelineMessage, GroupOutgoingContent> => ({
    keep: (message, content, localFile) => unsentGroupMessageService.keep(userId, chatId, { message, content, ...(localFile ? { localFile } : {}) }),
    drop: (messageId) => unsentGroupMessageService.drop(userId, chatId, [messageId]),
    find: (messageId) => unsentGroupMessageService.list(userId, chatId).find(({ message }) => message.id === messageId),
  }), [chatId, userId]);

  return { messages, outbox };
}
