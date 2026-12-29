import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner-native';
import { orderChatLists } from '@/lib/messaging/chatLists';
import { chatListsService } from '@/lib/services/ChatListsService';
import type { ChatList } from '@/lib/types/groupChat';

export type ChatListsState = {
  /** Favorites first; it is there even when it is empty. */
  lists: ChatList[];
  createList: (name: string, chatIds: string[]) => Promise<void>;
  renameList: (listId: string, name: string) => Promise<void>;
  removeList: (listId: string) => Promise<void>;
  setChats: (list: ChatList, chatIds: string[], isIn: boolean) => Promise<void>;
};

const NO_LISTS = orderChatLists([]);

/** The person's own chat lists, live. Every change shows at once and says so when it was not saved. */
export function useChatLists(userId: string): ChatListsState {
  const [loaded, setLoaded] = useState<{ userId: string; lists: ChatList[] } | null>(null);
  useEffect(() => {
    if (!userId) return;
    return chatListsService.subscribe(userId, (lists) => setLoaded({ userId, lists }));
  }, [userId]);
  const lists = loaded?.userId === userId ? loaded.lists : NO_LISTS;

  return useMemo(() => {
    const save = async (change: Promise<void>): Promise<void> => {
      try {
        await change;
      } catch (error: unknown) {
        console.error('[useChatLists] Error:', error);
        toast.error('The list was not saved. Try again.');
      }
    };
    return {
      lists,
      createList: (name, chatIds) => save(chatListsService.create(userId, name, chatIds)),
      renameList: (listId, name) => save(chatListsService.rename(userId, listId, name)),
      removeList: (listId) => save(chatListsService.remove(userId, listId)),
      setChats: (list, chatIds, isIn) => save(chatListsService.setChats(userId, list, chatIds, isIn)),
    };
  }, [lists, userId]);
}
