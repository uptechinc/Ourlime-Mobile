import type { ConversationEntry } from '@/lib/messaging/MessagingService';
import { isMuteActive } from '@/lib/messaging/muteState';
import type { GroupChatSummary } from '@/lib/types/groupChat';

/** The chat list: 1:1 chats and community chats as one list. Pure rules, no React and no Firebase. */

export type ChatListFilter = 'all' | 'unread' | 'communities' | 'archived';

type ChatListItemFields = {
  /** One id for both kinds: a person and a chat could share an id. */
  key: string;
  title: string;
  /** Milliseconds of the latest message; 0 when there is none. */
  activityAt: number;
  unreadCount: number;
  isPinned: boolean;
  isArchived: boolean;
  isMuted: boolean;
};
export type PersonChatItem = ChatListItemFields & { kind: 'person'; person: ConversationEntry };
export type CommunityChatItem = ChatListItemFields & { kind: 'community'; chat: GroupChatSummary };
export type ChatListItem = PersonChatItem | CommunityChatItem;

/** A Community's name above its chats, under the Groups chip. */
export type ChatListHeading = { kind: 'heading'; key: string; communityId: string; title: string; imageUrl: string };
export type ChatListRow = ChatListItem | ChatListHeading;

export const personChatKey = (userId: string): string => `person:${userId}`;
export const communityChatKey = (chatId: string): string => `community:${chatId}`;

const timeOf = (person: ConversationEntry): number => (person.lastMessageTime?.seconds ?? 0) * 1000;

export function toPersonItem(person: ConversationEntry, viewerId: string, now: number): PersonChatItem {
  return {
    kind: 'person',
    key: personChatKey(person.uid),
    person,
    title: `${person.firstName ?? ''} ${person.lastName ?? ''}`.trim() || person.userName || 'Member',
    activityAt: timeOf(person),
    // A chat whose last message is the person's own is never unread.
    unreadCount: person.lastMessageSenderId === viewerId ? 0 : person.unreadCount ?? 0,
    isPinned: person.isPinned === true,
    isArchived: person.isArchived === true,
    isMuted: isMuteActive(person.mutedUntil, now),
  };
}

export function toCommunityItem(chat: GroupChatSummary, now: number): CommunityChatItem {
  return {
    kind: 'community',
    key: communityChatKey(chat.chatId),
    chat,
    title: chat.name,
    // A call that goes on brings its chat up, as a new message does.
    activityAt: Math.max(chat.lastActivityAt, chat.ongoingCall?.startedAt ?? 0),
    unreadCount: chat.unreadCount,
    isPinned: chat.isPinned,
    isArchived: chat.isArchived,
    isMuted: isMuteActive(chat.mutedUntil, now),
  };
}

/** Counts toward the tab badge and the Unread chip: a muted chat only when someone mentioned this person. */
export function needsAttention(item: ChatListItem): boolean {
  if (item.isArchived || item.unreadCount === 0) return false;
  return !item.isMuted || (item.kind === 'community' && item.chat.mentionCount > 0);
}

function matchesFilter(item: ChatListItem, filter: ChatListFilter): boolean {
  if (filter === 'archived') return item.isArchived;
  if (item.isArchived) return false;
  // The same chats as the number on the chip.
  if (filter === 'unread') return needsAttention(item);
  if (filter === 'communities') return item.kind === 'community';
  // Friends never written to are in the data too; they show only when searched for.
  return item.kind === 'community' || Boolean(item.person.lastMessage) || item.activityAt > 0;
}

/** The name, the Community's name, or the last message, as the row shows them. */
function matchesSearch(item: ChatListItem, query: string): boolean {
  const lastMessage = item.kind === 'community' ? item.chat.lastMessagePreview : item.person.lastMessage ?? '';
  const names = item.kind === 'community' ? [item.chat.name, item.chat.communityTitle] : [item.title, item.person.userName ?? ''];
  // "[SYS:CALL_ENDED]" and the like are not words anybody wrote.
  return [...names, lastMessage.startsWith('[SYS:') ? '' : lastMessage].some((text) => text.toLocaleLowerCase().includes(query));
}

/** What the list shows for a chip or a search (a search looks through every chat). Pinned chats come first. */
export function selectChats(items: readonly ChatListItem[], filter: ChatListFilter, search: string): ChatListItem[] {
  // "@ann" finds the username ann.
  const query = search.trim().toLocaleLowerCase().replace(/^@(?=.)/, '');
  const shown = items.filter((item) => (query ? matchesSearch(item, query) : matchesFilter(item, filter)));
  const isPinnedFirst = !query && filter !== 'archived';
  return shown.sort((left, right) => (isPinnedFirst ? Number(right.isPinned) - Number(left.isPinned) : 0) || right.activityAt - left.activityAt);
}

const KIND_ORDER = { announcements: 0, general: 1, group: 2 } as const;

/** Inside one Community: Announcements, the pinned chats, General, then by latest activity. */
export function compareInCommunity(left: CommunityChatItem, right: CommunityChatItem): number {
  return Number(right.chat.kind === 'announcements') - Number(left.chat.kind === 'announcements')
    || Number(right.isPinned) - Number(left.isPinned)
    || KIND_ORDER[left.chat.kind] - KIND_ORDER[right.chat.kind]
    || right.activityAt - left.activityAt;
}

/** Community chats under their Community, the most recently active Community first, and the other groups last. */
export function groupByCommunity(items: readonly ChatListItem[]): ChatListRow[] {
  const groups = new Map<string, CommunityChatItem[]>();
  items.forEach((item) => {
    if (item.kind !== 'community') return;
    const group = groups.get(item.chat.communityId);
    if (group) group.push(item);
    else groups.set(item.chat.communityId, [item]);
  });
  const latest = (group: CommunityChatItem[]): number => Math.max(...group.map((item) => item.activityAt));
  return [...groups.values()].sort((left, right) => Number(Boolean(right[0].chat.communityId)) - Number(Boolean(left[0].chat.communityId)) || latest(right) - latest(left)).flatMap((group): ChatListRow[] => {
    const [{ chat }] = group;
    // Groups outside any Community have nothing to stand under but the word for them.
    return [
      !chat.communityId ? { kind: 'heading', key: 'heading:', communityId: '', title: 'Other groups', imageUrl: '' } : { kind: 'heading', key: `heading:${chat.communityId}`, communityId: chat.communityId, title: chat.communityTitle || 'Community', imageUrl: chat.communityImageUrl },
      ...[...group].sort(compareInCommunity),
    ];
  });
}

/** "Ann: See you there", "You: Thanks", or the text alone for system lines and private chats. */
export function communityPreview(chat: GroupChatSummary, viewerId: string): string {
  if (!chat.lastMessagePreview) return chat.kind === 'announcements' ? 'No announcements yet' : 'No messages yet';
  if (chat.lastMessageType === 'system') return chat.lastMessagePreview;
  const sender = chat.lastMessageSenderId === viewerId ? 'You' : chat.lastMessageSenderName.trim().split(/\s+/)[0];
  return sender ? `${sender}: ${chat.lastMessagePreview}` : chat.lastMessagePreview;
}

export type ChatSelection = {
  allPinned: boolean;
  allArchived: boolean;
  allMuted: boolean;
  anyUnread: boolean;
  people: number;
  communityChats: number;
  /** Not Announcements: that chat goes only with its Community. */
  leavableChats: number;
  /** Chosen groups outside any Community. */
  standaloneChats: number;
};

/** What the selection bar offers: "Unpin" only when every chosen chat is pinned, and so on. */
export function describeSelection(items: readonly ChatListItem[]): ChatSelection {
  const chats = items.filter((item): item is CommunityChatItem => item.kind === 'community');
  const communityChats = chats.length;
  return {
    allPinned: items.length > 0 && items.every((item) => item.isPinned),
    allArchived: items.length > 0 && items.every((item) => item.isArchived),
    allMuted: items.length > 0 && items.every((item) => item.isMuted),
    anyUnread: items.some((item) => item.unreadCount > 0),
    people: items.length - communityChats,
    communityChats,
    leavableChats: chats.filter(({ chat }) => chat.kind !== 'announcements').length,
    standaloneChats: chats.filter(({ chat }) => !chat.communityId).length,
  };
}

const pad = (value: number): string => String(value).padStart(2, '0');
const startOfDay = (time: number): number => new Date(time).setHours(0, 0, 0, 0);

/** "3:05 PM" today, "Yesterday", "Mon" within a week, "Mar 4", or with the year when it was another one. */
export function chatListTime(time: number, now = Date.now()): string {
  if (time <= 0) return '';
  const date = new Date(time);
  // Rounded, because a day is 23 or 25 hours long when the clocks change.
  const days = Math.round((startOfDay(now) - startOfDay(time)) / 86_400_000);
  if (days <= 0) return `${date.getHours() % 12 || 12}:${pad(date.getMinutes())} ${date.getHours() >= 12 ? 'PM' : 'AM'}`;
  if (days === 1) return 'Yesterday';
  if (days < 7) return date.toLocaleDateString('en-US', { weekday: 'short' });
  const isThisYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString('en-US', isThisYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}
