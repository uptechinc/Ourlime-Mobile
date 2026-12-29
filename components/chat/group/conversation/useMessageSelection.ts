import { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner-native';
import { MAX_SELECTED_MESSAGES } from '@/lib/chat/groupMessageFeatures';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';

export type MessageSelection = {
  isSelecting: boolean;
  selectedIds: ReadonlySet<string>;
  /** The chosen messages that are still there, oldest first. */
  selected: GroupTimelineMessage[];
  start: (messages: readonly GroupTimelineMessage[]) => void;
  toggle: (messages: readonly GroupTimelineMessage[]) => void;
  stop: () => void;
};

const isThere = (message: GroupTimelineMessage): boolean => !message.isDeletedForEveryone && !message.localState && message.type !== 'system';

/** Several messages chosen to copy, forward, star or delete together. An album is chosen as a whole. */
export function useMessageSelection(messages: readonly GroupTimelineMessage[], userId: string): MessageSelection {
  // Kept as messages, so a selection also survives a jump to another part of the chat.
  const [picked, setPicked] = useState<ReadonlyMap<string, GroupTimelineMessage> | null>(null);
  const selected = useMemo(() => {
    if (!picked) return [];
    const current = new Map(messages.map((message) => [message.id, message]));
    return [...picked.values()].map((message) => current.get(message.id) ?? message)
      .filter((message) => isThere(message) && !message.deletedFor?.includes(userId))
      .sort((left, right) => left.timestamp - right.timestamp);
  }, [messages, picked, userId]);
  const selectedIds = useMemo(() => new Set(selected.map((message) => message.id)), [selected]);

  return {
    isSelecting: picked !== null,
    selectedIds,
    selected,
    start: useCallback((first) => setPicked(new Map(first.filter(isThere).map((message) => [message.id, message]))), []),
    stop: useCallback(() => setPicked(null), []),
    toggle: useCallback((group) => {
      const usable = group.filter(isThere);
      const isRemoving = usable.every((message) => selectedIds.has(message.id));
      if (!isRemoving && new Set([...selectedIds, ...usable.map((message) => message.id)]).size > MAX_SELECTED_MESSAGES) {
        toast(`You can choose up to ${MAX_SELECTED_MESSAGES} messages.`);
        return;
      }
      setPicked((current) => {
        const next = new Map(current);
        usable.forEach((message) => { if (isRemoving) next.delete(message.id); else next.set(message.id, message); });
        return next;
      });
    }, [selectedIds]),
  };
}
