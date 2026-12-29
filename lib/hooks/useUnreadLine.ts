import { useCallback, useState } from 'react';
import { getMsgId } from '@/lib/messaging/chatMessageHelpers';
import { findFirstUnread } from '@/lib/messaging/directMessages';
import type { FullMessage } from '@/lib/messaging/MessagingService';
import { serverClockService } from '@/lib/services/ServerClockService';
import { useResourceStore } from '@/lib/store/useResourceStore';

/**
 * The message under the "New messages" line: the first one that was waiting when the chat was opened. The chat list's
 * count says how many were waiting, since opening the chat marks them as read. `messages`: oldest first.
 */
export function useUnreadLine(messages: readonly FullMessage[], friendId: string, viewerId: string, isLive: boolean): { messageId: string | null; hide: () => void } {
  const [opened] = useState(() => ({
    at: serverClockService.nowSync(),
    count: useResourceStore.getState().conversations.data?.find((conversation) => conversation.uid === friendId)?.unreadCount ?? null,
  }));
  const [messageId, setMessageId] = useState<string | null>(null);
  const [isHidden, setIsHidden] = useState(false);

  // A jumped-to window doesn't have the newest messages, so the line found before stays.
  if (isLive && !isHidden && opened.count !== 0) {
    let next = messageId;
    if (opened.count === null) next ??= findFirstUnread(messages, viewerId, opened.at)?.messageId ?? null;
    else {
      const received = messages.filter((message) => message.senderId === friendId && message.timestamp.toMillis() <= opened.at);
      const first = received[Math.max(0, received.length - opened.count)];
      next = first ? getMsgId(first) : null;
    }
    if (next !== messageId) setMessageId(next);
  }
  const hide = useCallback(() => setIsHidden(true), []);
  return { messageId: isHidden ? null : messageId, hide };
}
