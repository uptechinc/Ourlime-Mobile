import { compareInCommunity, toCommunityItem, type CommunityChatItem } from '@/lib/messaging/chatList';
import type { GroupChatHome, GroupChatListItem, GroupChatSummary } from '@/lib/types/groupChat';

/** What a Community's list of chats shows, in order. */
export type CommunityHomeRow =
  | { kind: 'actions'; key: 'actions' }
  | { kind: 'section'; key: string; title: string }
  | { kind: 'requests'; key: string; chat: GroupChatListItem }
  | { kind: 'mine'; key: string; item: CommunityChatItem }
  | { kind: 'joinable'; key: string; chat: GroupChatListItem };

/** A chat the person is in, before its own live row has arrived (just joined, or older than the 200 kept live). */
const rowFromHome = (chat: GroupChatListItem): GroupChatSummary => ({
  chatId: chat.id,
  communityId: chat.communityId,
  communityTitle: chat.communityTitle,
  communityImageUrl: chat.communityImageUrl,
  kind: chat.kind,
  name: chat.name,
  imageUrl: chat.imageUrl,
  role: chat.viewerRole === 'admin' ? 'admin' : 'member',
  unreadCount: 0,
  mentionCount: 0,
  lastMessagePreview: chat.lastMessage?.preview ?? '',
  lastMessageSenderId: chat.lastMessage?.senderId ?? '',
  lastMessageSenderName: chat.lastMessage?.senderName ?? '',
  lastMessageType: chat.lastMessage?.type ?? '',
  lastActivityAt: chat.lastActivityAt,
  lastReadAt: 0,
  clearedAt: 0,
  isPinned: false,
  isArchived: false,
  mutedUntil: 0,
});

/** The person's chats of this Community, in order. The live rows win. */
export function chatsOfViewer(home: GroupChatHome | null, rows: readonly GroupChatSummary[], communityId: string, now: number): CommunityChatItem[] {
  const live = rows.filter((row) => row.communityId === communityId);
  const liveIds = new Set(live.map((row) => row.chatId));
  const others = (home?.chats ?? []).filter((chat) => chat.isMember && !liveIds.has(chat.id)).map(rowFromHome);
  return [...live, ...others]
    .map((row) => toCommunityItem(row, now))
    .sort(compareInCommunity);
}

/** Who waits for an answer first, then Announcements, the groups the person is in, and the ones to join. */
export function communityHomeRows(home: GroupChatHome | null, mine: readonly CommunityChatItem[]): CommunityHomeRow[] {
  const mineIds = new Set(mine.map((item) => item.chat.chatId));
  const announcements = mine.filter((item) => item.chat.kind === 'announcements');
  const chats = mine.filter((item) => item.chat.kind !== 'announcements');
  const joinable = (home?.chats ?? []).filter((chat) => !mineIds.has(chat.id));
  const requests = (home?.chats ?? []).filter((chat) => chat.pendingRequests > 0);
  const toRow = (item: CommunityChatItem): CommunityHomeRow => ({ kind: 'mine', key: item.key, item });
  return [
    { kind: 'actions', key: 'actions' },
    ...requests.map((chat): CommunityHomeRow => ({ kind: 'requests', key: `requests:${chat.id}`, chat })),
    ...announcements.map(toRow),
    ...(chats.length > 0 ? [{ kind: 'section', key: 'section:mine', title: 'Groups you\'re in' } as const] : []),
    ...chats.map(toRow),
    ...(joinable.length > 0 ? [{ kind: 'section', key: 'section:joinable', title: 'Groups you can join' } as const] : []),
    ...joinable.map((chat): CommunityHomeRow => ({ kind: 'joinable', key: `joinable:${chat.id}`, chat })),
  ];
}
