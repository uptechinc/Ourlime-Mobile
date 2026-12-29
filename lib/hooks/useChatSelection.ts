import { useCallback, useMemo, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { toast } from 'sonner-native';
import { showUndoToast } from '@/components/ui/UndoToast';
import { describeSelection, type ChatListItem, type ChatSelection } from '@/lib/messaging/chatList';
import { chatListActionService } from '@/lib/services/ChatListActionService';
import { groupChatErrorMessage } from '@/lib/services/GroupChatService';

const NONE: ReadonlySet<string> = new Set();

/** What a swipe does to one chat. */
type ChatSwipeActions = { toggleRead: (item: ChatListItem) => void; toggleArchive: (item: ChatListItem) => void };

type ChatSelectionState = {
  isSelecting: boolean;
  selectedKeys: ReadonlySet<string>;
  selected: ChatListItem[];
  summary: ChatSelection;
  toggle: (item: ChatListItem) => void;
  /** Chooses every given chat, or none when they all are. */
  toggleAll: (visible: readonly ChatListItem[]) => void;
  stop: () => void;
  togglePin: () => void;
  toggleArchive: () => void;
  toggleRead: () => void;
  mute: (mutedUntil: number) => void;
  clear: () => void;
  leave: () => void;
  swipe: ChatSwipeActions;
};

/** Choosing several chats and what can be done with them. Changes show at once; a failure is put back and said in a toast. */
export function useChatSelection(userId: string, items: readonly ChatListItem[]): ChatSelectionState {
  const [selectedKeys, setSelectedKeys] = useState<ReadonlySet<string>>(NONE);
  // A chat that left the list meanwhile (deleted elsewhere) is no longer chosen.
  const selected = useMemo(() => (selectedKeys.size === 0 ? [] : items.filter((item) => selectedKeys.has(item.key))), [items, selectedKeys]);
  const summary = useMemo(() => describeSelection(selected), [selected]);

  const stop = useCallback(() => setSelectedKeys(NONE), []);
  const toggle = useCallback((item: ChatListItem) => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedKeys((current) => {
      const next = new Set(current);
      if (!next.delete(item.key)) next.add(item.key);
      return next;
    });
  }, []);
  const toggleAll = (visible: readonly ChatListItem[]): void => {
    setSelectedKeys((current) => (visible.every((item) => current.has(item.key)) ? NONE : new Set(visible.map((item) => item.key))));
  };

  /** Answers whether everything was saved; it says why when it was not. */
  const change = async (chosen: ChatListItem[], save: (chosen: ChatListItem[]) => Promise<number>, verb: string, noun = 'chat'): Promise<boolean> => {
    if (chosen.length === 0) return false;
    try {
      const failed = await save(chosen);
      if (failed > 0) toast.error(failed === 1 ? `Could not ${verb} the ${noun}. Try again.` : `Could not ${verb} ${failed} ${noun}s. Try again.`);
      return failed === 0;
    } catch (error: unknown) {
      toast.error(groupChatErrorMessage(error, `Could not ${verb} the ${noun}. Try again.`));
      return false;
    }
  };
  const run = async (save: (chosen: ChatListItem[]) => Promise<number>, verb: string, noun?: string): Promise<void> => {
    const chosen = selected;
    stop();
    await change(chosen, save, verb, noun);
  };
  const setArchived = async (chosen: ChatListItem[], isArchived: boolean): Promise<void> => {
    const save = (value: boolean): Promise<boolean> => change(chosen, (items) => chatListActionService.setArchived(userId, items, value), value ? 'archive' : 'unarchive');
    if (!await save(isArchived)) return;
    const chats = chosen.length === 1 ? 'Chat' : `${chosen.length} chats`;
    showUndoToast(`${chats} ${isArchived ? 'archived' : 'moved back to your chats'}`, () => void save(!isArchived));
  };
  const setRead = (chosen: ChatListItem[], isRead: boolean): Promise<boolean> => change(
    chosen,
    (items) => (isRead ? chatListActionService.markRead(userId, items) : chatListActionService.markUnread(userId, items)),
    isRead ? 'mark as read' : 'mark as unread',
  );

  return {
    isSelecting: selected.length > 0,
    selectedKeys,
    selected,
    summary,
    toggle,
    toggleAll,
    stop,
    togglePin: () => void run((chosen) => chatListActionService.setPinned(userId, chosen, !summary.allPinned), summary.allPinned ? 'unpin' : 'pin'),
    toggleArchive: () => {
      stop();
      void setArchived(selected, !summary.allArchived);
    },
    toggleRead: () => {
      stop();
      void setRead(selected, summary.anyUnread);
    },
    mute: (mutedUntil) => void run((chosen) => chatListActionService.setMuted(userId, chosen, mutedUntil), mutedUntil === 0 ? 'unmute' : 'mute'),
    clear: () => void run((chosen) => chatListActionService.clear(userId, chosen), 'clear'),
    leave: () => void run((chosen) => chatListActionService.leave(chosen), 'leave', 'group'),
    swipe: {
      toggleRead: (item) => void setRead([item], item.unreadCount > 0),
      toggleArchive: (item) => void setArchived([item], !item.isArchived),
    },
  };
}
