import type { ChatListItem } from '@/lib/messaging/chatList';
import { isGroupChatId } from '../navigation/groupChatRoutes';
import { FAVORITES_LIST_ID, type ChatList } from '../types/groupChat';

/** The person's own lists of chats. Pure rules, the same as the website's. */

export const FAVORITES_NAME = 'Favorites';
export const CHAT_LIST_NAME_LENGTH = 30;
/** Favorites included. */
export const MAX_CHAT_LISTS = 20;
/** The chips and sheets always have Favorites, also before anything was added to it. */
const EMPTY_FAVORITES: ChatList = { id: FAVORITES_LIST_ID, name: FAVORITES_NAME, chatIds: [], createdAt: 0 };

/** Favorites first, then the oldest list first, so a new chip comes last and none of them move. */
export function orderChatLists(lists: readonly ChatList[]): ChatList[] {
  const favorites = lists.find((list) => list.id === FAVORITES_LIST_ID) ?? EMPTY_FAVORITES;
  return [favorites, ...lists.filter((list) => list.id !== FAVORITES_LIST_ID).sort((first, second) => first.createdAt - second.createdAt || first.name.localeCompare(second.name))];
}

/** What a list keeps of a chat: a group's id, or the other person's user id. */
export const listIdOf = (item: ChatListItem): string => (item.kind === 'person' ? item.person.uid : item.chat.chatId);

/** The chats of one list. An archived chat stays in the list but shows only under Archived, as on the website. */
export function chatsInList(items: readonly ChatListItem[], list: ChatList): ChatListItem[] {
  const ids = new Set(list.chatIds);
  return items.filter((item) => !item.isArchived && ids.has(listIdOf(item))).sort((left, right) => Number(right.isPinned) - Number(left.isPinned) || right.activityAt - left.activityAt);
}

/** Whether a list has a 1:1 chat that is not loaded yet. Groups are always all loaded, so a missing one was left. */
export function hasUnloadedPeople(items: readonly ChatListItem[], list: ChatList): boolean {
  const loadedIds = new Set(items.map(listIdOf));
  return list.chatIds.some((id) => !isGroupChatId(id) && !loadedIds.has(id));
}

/** Why a name cannot be used, or null. */
export function chatListNameProblem(name: string, lists: readonly ChatList[], ownId = ''): string | null {
  const wanted = name.trim().toLocaleLowerCase();
  if (!wanted) return 'Enter a name.';
  return lists.some((list) => list.id !== ownId && list.name.trim().toLocaleLowerCase() === wanted) ? 'You already have a list with this name.' : null;
}
