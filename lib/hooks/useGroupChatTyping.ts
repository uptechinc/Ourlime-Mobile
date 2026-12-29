import { useEffect, useState } from 'react';
import { useTypingPings } from '@/lib/hooks/useTypingPings';
import { groupChatLiveService } from '@/lib/services/GroupChatLiveService';
import { groupChatService } from '@/lib/services/GroupChatService';

const PING_EVERY_MS = 4_000;
/** Someone who closed the app never says "stopped": their last ping counts this long. */
const TYPING_LASTS_MS = 8_000;
const setTyping = (chatId: string, isTyping: boolean): Promise<void> => groupChatService.setTyping(chatId, isTyping);

type GroupChatTyping = {
  /** Who else is typing now, longest first. */
  typingUserIds: string[];
  /** Call with the text on every change. */
  notifyTyping: (text: string) => void;
  /** Call when a message is sent. */
  stopTyping: () => void;
};

/** Who is typing in a community chat, and telling the others that this person is. */
export function useGroupChatTyping(chatId: string): GroupChatTyping {
  const [typing, setTypingUsers] = useState<{ chatId: string; userIds: string[] }>({ chatId: '', userIds: [] });
  const { notifyTyping, stopTyping } = useTypingPings(chatId, setTyping, PING_EVERY_MS);

  useEffect(() => {
    if (!chatId) return;
    let isFirst = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // Counted from when each ping arrived here, so a phone with a wrong clock still shows it for the right time.
    const arrivals = new Map<string, number>();
    const show = (): void => {
      const now = Date.now();
      for (const [userId, until] of arrivals) if (until <= now) arrivals.delete(userId);
      const userIds = [...arrivals.keys()];
      setTypingUsers((current) => (current.chatId === chatId && current.userIds.join() === userIds.join() ? current : { chatId, userIds }));
      if (timer) clearTimeout(timer);
      timer = arrivals.size > 0 ? setTimeout(show, Math.max(0, Math.min(...arrivals.values()) - now) + 20) : null;
    };
    const lastPings = new Map<string, number>();
    const unsubscribe = groupChatLiveService.subscribeTyping(chatId, (pings) => {
      const now = Date.now();
      const present = new Set(pings.map(({ userId }) => userId));
      for (const userId of [...arrivals.keys()]) if (!present.has(userId)) arrivals.delete(userId);
      for (const { userId, at } of pings) {
        if (lastPings.get(userId) === at) continue;
        lastPings.set(userId, at);
        // Pings already there when the chat opens may be left over from long ago.
        if (isFirst && Math.abs(now - at) > TYPING_LASTS_MS) continue;
        arrivals.set(userId, now + TYPING_LASTS_MS);
      }
      isFirst = false;
      show();
    });
    return () => {
      unsubscribe();
      if (timer) clearTimeout(timer);
    };
  }, [chatId]);

  return { typingUserIds: typing.chatId === chatId ? typing.userIds : [], notifyTyping, stopTyping };
}
