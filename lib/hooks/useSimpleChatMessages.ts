import { useCallback, useEffect, useMemo } from 'react';
import type { Timestamp } from 'firebase/firestore';
import { newestTime } from '@/lib/services/ChatClearRules';
import { simpleChatMessageService } from '@/lib/services/SimpleChatMessageService';
import { useChatTimeline, type ChatTimelineResult, type ChatTimelineSource } from '@/lib/hooks/useChatTimeline';
import type { MessageWindowTarget } from '@/lib/services/ChatDataService';
import type { FullMessage } from '@/lib/messaging/MessagingService';

export type { ChatTimelineMode } from '@/lib/hooks/useChatTimeline';

type SimpleChatMessagesResult = Omit<ChatTimelineResult<FullMessage, MessageWindowTarget>, 'loadedMessages'> & {
  /** The time of the newest saved message that has arrived on this phone. */
  newestLoadedTime: () => Timestamp | null;
  /** The ids of the messages loaded here. */
  loadedIds: () => string[];
};

/** The messages of a 1:1 chat. */
export function useSimpleChatMessages(peerId: string, chatId: string): SimpleChatMessagesResult {
  const source = useMemo((): ChatTimelineSource<FullMessage, MessageWindowTarget> => ({
    name: 'useSimpleChatMessages',
    isReady: Boolean(peerId && chatId),
    getId: (message) => simpleChatMessageService.getMessageId(message),
    merge: (current, incoming) => simpleChatMessageService.mergeMessages(current, incoming),
    updateShown: (current, incoming) => simpleChatMessageService.updateShownMessages(current, incoming),
    isIncoming: (message) => message.senderId === peerId,
    isNewerThan: (message, clearedAt) => message.localState !== 'failed' && message.timestamp.toMillis() > clearedAt,
    loadCached: () => simpleChatMessageService.getCachedLatest(chatId),
    keepLatest: (range) => simpleChatMessageService.keepLatest(chatId, range),
    loadLatest: () => simpleChatMessageService.loadLatest(peerId),
    loadOlder: (cursor) => simpleChatMessageService.loadOlder(peerId, cursor),
    loadNewer: (cursor) => simpleChatMessageService.loadNewer(peerId, cursor),
    loadWindow: (target) => simpleChatMessageService.loadWindow(peerId, target),
    loadMessage: (message) => simpleChatMessageService.loadMessage(peerId, chatId, message),
    subscribe: (onMessages) => simpleChatMessageService.subscribeToRecent(chatId, (messages) => onMessages(messages), () => undefined),
    isOfflineError: (error) => simpleChatMessageService.isOfflineError(error),
    describeError: (error) => (error instanceof Error ? error.message : 'Could not load messages.'),
  }), [chatId, peerId]);
  const { loadedMessages, ...timeline } = useChatTimeline(source);

  const messageCount = timeline.messages.length;
  useEffect(() => {
    if (!peerId || messageCount === 0) return;
    void simpleChatMessageService.markRead(peerId).catch(() => undefined);
  }, [messageCount, peerId]);

  return {
    ...timeline,
    loadedIds: useCallback(() => loadedMessages().flatMap((message) => message.id ?? []), [loadedMessages]),
    newestLoadedTime: useCallback(() => newestTime(loadedMessages()
      .filter((message) => !message.localState)
      .map((message) => message.timestamp)), [loadedMessages]),
  };
}
