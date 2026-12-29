import { useMemo } from 'react';
import { useGroupChatRows } from '@/lib/hooks/useGroupChat';
import { useMuteClock } from '@/lib/hooks/useMuteClock';
import { needsAttention, toCommunityItem, toPersonItem } from '@/lib/messaging/chatList';
import { useResourceStore } from '@/lib/store/useResourceStore';

/** Chats with something new, for the tab badge: the same number as the chat list's Unread chip. */
export function useUnreadChatCount(userId: string): number {
  const people = useResourceStore((state) => state.conversations.data);
  const { rows } = useGroupChatRows();
  const now = useMuteClock((people ?? []).map((person) => person.mutedUntil));
  const minute = Math.floor(now / 60_000);
  return useMemo(() => {
    const time = Date.now();
    return [...(people ?? []).map((person) => toPersonItem(person, userId, time)), ...rows.map((row) => toCommunityItem(row, time))].filter(needsAttention).length;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recounted when a timed mute may have ended
  }, [minute, people, rows, userId]);
}
