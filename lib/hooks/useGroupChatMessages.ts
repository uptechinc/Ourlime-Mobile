import { useCallback, useMemo } from 'react';
import { useMuteClock } from '@/lib/hooks/useMuteClock';
import { useChatTimeline, type ChatTimelineResult, type ChatTimelineSource } from '@/lib/hooks/useChatTimeline';
import { hasGroupTimelineGap, isGroupMessageVisible, mergeGroupMessages, updateShownGroupMessages, type GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { groupChatMessageService } from '@/lib/services/GroupChatMessageService';
import { groupChatErrorMessage, isGroupChatOffline } from '@/lib/services/GroupChatService';

type GroupChatMessagesResult = Omit<ChatTimelineResult<GroupTimelineMessage, string>, 'loadedMessages'> & {
  /** The time (ms) of the newest saved message that has arrived on this phone, or 0. For "Clear chat" and mark as read. */
  newestLoadedTime: () => number;
};

/**
 * The messages of a community chat, oldest first, without the ones this person hid or cleared.
 * `clearedAt`: the row's clearedAt, or null while the row isn't known yet (nothing loads). `jumpToMessage` takes a message id.
 */
export function useGroupChatMessages(chatId: string, userId: string, clearedAt: number | null): GroupChatMessagesResult {
  const since = clearedAt ?? 0;
  const source = useMemo((): ChatTimelineSource<GroupTimelineMessage, string> => ({
    name: 'useGroupChatMessages',
    isReady: Boolean(chatId && userId) && clearedAt !== null,
    getId: (message) => message.id,
    merge: mergeGroupMessages,
    updateShown: updateShownGroupMessages,
    hasGap: hasGroupTimelineGap,
    isUnsent: (message) => message.localState !== undefined,
    isIncoming: (message) => message.senderId !== userId && message.type !== 'system',
    isNewerThan: (message, time) => message.localState !== 'failed' && message.timestamp > time,
    loadCached: () => groupChatMessageService.getCachedLatest(chatId, since),
    keepLatest: (range) => groupChatMessageService.keepLatest(chatId, range),
    loadLatest: () => groupChatMessageService.loadLatest(chatId, since),
    loadOlder: (cursor) => groupChatMessageService.loadOlder(chatId, since, cursor),
    loadNewer: (cursor) => groupChatMessageService.loadNewer(chatId, since, cursor),
    loadWindow: (messageId) => groupChatMessageService.loadAround(chatId, since, messageId),
    loadMessage: (message) => groupChatMessageService.loadMessage(chatId, message.id),
    subscribe: (onMessages) => groupChatMessageService.subscribeRecent(chatId, since, onMessages, (error) => console.error('[useGroupChatMessages.subscribe] Error:', error)),
    isOfflineError: isGroupChatOffline,
    describeError: (error) => groupChatErrorMessage(error, 'Could not load messages.'),
  }), [chatId, clearedAt, since, userId]);
  const { loadedMessages, messages: allMessages, ...timeline } = useChatTimeline(source);
  // Disappearing messages go at their time, also while the chat is open.
  const now = useMuteClock(allMessages.map((message) => message.expiresAt));
  const expiredCount = allMessages.filter((message) => message.expiresAt && message.expiresAt <= now).length;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- expiredCount changes when a message's time is over
  const messages = useMemo(() => allMessages.filter((message) => isGroupMessageVisible(message, userId, since)), [allMessages, expiredCount, since, userId]);

  return {
    ...timeline,
    messages,
    newestLoadedTime: useCallback(() => loadedMessages().reduce((newest, message) => (message.localState ? newest : Math.max(newest, message.timestamp)), 0), [loadedMessages]),
  };
}
