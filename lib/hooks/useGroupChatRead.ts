import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from 'expo-router';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { groupChatResourceService } from '@/lib/services/GroupChatResourceService';
import type { GroupChatSummary } from '@/lib/types/groupChat';

type GroupChatReadOptions = {
  chatId: string;
  row: GroupChatSummary | null;
  /** From useGroupChatMessages. */
  messages: readonly GroupTimelineMessage[];
  /** The newest messages are on screen: timeline mode 'live'. */
  isLive: boolean;
};

/**
 * Marks the chat read while it is really on screen (focused, app open, newest messages loaded).
 * Answers where the "Unread messages" line goes: messages from others after this time (ms), or null for no line. It stays as
 * it was when the chat opened.
 */
export function useGroupChatRead({ chatId, row, messages, isLive }: GroupChatReadOptions): number | null {
  const isFocused = useIsFocused();
  const [isForeground, setIsForeground] = useState(AppState.currentState === 'active');
  const [opened, setOpened] = useState<{ chatId: string; unreadFrom: number | null } | null>(null);
  const isOnScreen = isFocused && isForeground;

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setIsForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  // Noted during the first render that has the row, before anything below marks it read.
  if (row && opened?.chatId !== chatId) {
    const saved = groupChatResourceService.savedRow(chatId) ?? row;
    setOpened({ chatId, unreadFrom: saved.unreadCount > 0 ? saved.lastReadAt : null });
  }

  useEffect(() => {
    if (!chatId || !isOnScreen) return;
    groupChatResourceService.setOpenChat(chatId);
    return () => {
      if (groupChatResourceService.isOpen(chatId)) groupChatResourceService.setOpenChat(null);
    };
  }, [chatId, isOnScreen]);

  const isReady = isLive && isOnScreen && opened?.chatId === chatId;
  const newestTime = messages.reduce((newest, message) => (message.localState ? newest : Math.max(newest, message.timestamp)), 0);
  useEffect(() => {
    if (isReady && newestTime > 0) groupChatResourceService.markRead(chatId, newestTime);
  }, [chatId, isReady, newestTime]);

  return opened?.chatId === chatId ? opened.unreadFrom : null;
}
