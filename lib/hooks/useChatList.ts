import { useMemo } from 'react';
import { useActivityStatuses } from '@/lib/hooks/useActivityStatuses';
import { useConversations } from '@/lib/hooks/useConversations';
import { useGroupChatRows } from '@/lib/hooks/useGroupChat';
import { useMuteClock } from '@/lib/hooks/useMuteClock';
import { groupByCommunity, needsAttention, selectChats, toCommunityItem, toPersonItem, type ChatListFilter, type ChatListItem, type ChatListRow } from '@/lib/messaging/chatList';
import { chatsInList } from '@/lib/messaging/chatLists';
import type { ChatList } from '@/lib/types/groupChat';
import { groupChatResourceService } from '@/lib/services/GroupChatResourceService';
import type { ConversationEntry } from '@/lib/messaging/MessagingService';
import type { ActivityStatus } from '@/lib/services/PresenceService';

const NOBODY: ConversationEntry[] = [];

export type ChatListState = {
  /** Every chat of both kinds, for actions on chosen ones. */
  items: ChatListItem[];
  /** What to draw, in order. */
  rows: ChatListRow[];
  people: ConversationEntry[];
  activityOf: (person: ConversationEntry) => ActivityStatus;
  unreadChats: number;
  archivedChats: number;
  isLoading: boolean;
  isRefreshing: boolean;
  /** Why 1:1 chats, or community chats, could not be updated. */
  peopleError: string | null;
  communityError: string | null;
  hasMore: boolean;
  loadMore: () => Promise<void>;
  refresh: () => void;
};

/** The chat list's data. Community chats that fail to load never hide the 1:1 chats. */
export function useChatList(userId: string, filter: ChatListFilter, search: string, chosenList: ChatList | null = null): ChatListState {
  const { resource, refresh, loadMore, hasMore } = useConversations(userId);
  const community = useGroupChatRows();
  const people = resource.data ?? NOBODY;
  const peopleIds = useMemo(() => people.map((person) => person.uid), [people]);
  const activity = useActivityStatuses(peopleIds);

  // The list is rebuilt when a chat changes or a timed mute ends, not on every redraw.
  const now = useMuteClock([...people.map((person) => person.mutedUntil), ...community.rows.map((row) => row.mutedUntil)]);
  const mutedKeys = [...people.filter((person) => (person.mutedUntil ?? 0) > now).map((person) => person.uid), ...community.rows.filter((row) => row.mutedUntil > now).map((row) => row.chatId)].join(',');
  const items = useMemo(() => {
    const mutedNow = Date.now();
    return [...people.map((person) => toPersonItem(person, userId, mutedNow)), ...community.rows.map((row) => toCommunityItem(row, mutedNow))];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mutedKeys changes when a timed mute ends
  }, [community.rows, mutedKeys, people, userId]);

  const rows = useMemo(() => {
    // A search looks through every chat, whatever chip is chosen.
    if (chosenList && !search.trim()) return chatsInList(items, chosenList);
    const selected = selectChats(items, filter, search);
    return filter === 'communities' && !search.trim() ? groupByCommunity(selected) : selected;
  }, [chosenList, filter, items, search]);

  const isPeopleLoading = resource.data === null && (resource.status === 'idle' || resource.status === 'hydrating' || resource.status === 'refreshing');
  return {
    items,
    rows,
    people,
    activityOf: (person) => activity[person.uid] ?? (person.isOnline ? 'online' : 'offline'),
    unreadChats: items.filter(needsAttention).length,
    archivedChats: items.filter((item) => item.isArchived).length,
    isLoading: rows.length === 0 && (filter === 'communities' ? community.isLoading : isPeopleLoading),
    isRefreshing: resource.status === 'refreshing' && resource.data !== null,
    peopleError: resource.error?.message ?? null,
    communityError: community.errorMessage,
    hasMore,
    loadMore,
    refresh: () => {
      void refresh();
      if (!community.errorMessage || !userId) return;
      groupChatResourceService.pause();
      groupChatResourceService.start(userId);
    },
  };
}
