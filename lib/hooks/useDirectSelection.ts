import { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner-native';
import { getMsgId } from '@/lib/messaging/chatMessageHelpers';
import { DIRECT_CHAT_LIMITS } from '@/lib/messaging/directMessages';
import type { FullMessage } from '@/lib/messaging/MessagingService';

export type DirectSelection = {
  isSelecting: boolean;
  selectedIds: ReadonlySet<string>;
  /** The chosen messages that are still there, oldest first. */
  selected: FullMessage[];
  start: (messages: readonly FullMessage[]) => void;
  /** An album is chosen as a whole. */
  toggle: (messages: readonly FullMessage[]) => void;
  stop: () => void;
};

export const canSelectMessage = (message: FullMessage): boolean => !message.isDeletedForEveryone && !message.localState && !message.message.startsWith('[SYS:');

/** Several messages of a 1:1 chat chosen to copy, forward, star or delete together. */
export function useDirectSelection(messages: readonly FullMessage[]): DirectSelection {
  // Kept as messages, so a selection also survives a jump to another part of the chat.
  const [picked, setPicked] = useState<ReadonlyMap<string, FullMessage> | null>(null);
  const selected = useMemo(() => {
    if (!picked) return [];
    const current = new Map(messages.map((message) => [getMsgId(message), message]));
    return [...picked].map(([id, message]) => current.get(id) ?? message).filter(canSelectMessage)
      .sort((left, right) => left.timestamp.toMillis() - right.timestamp.toMillis());
  }, [messages, picked]);
  const selectedIds = useMemo(() => new Set(selected.map(getMsgId)), [selected]);

  const start = useCallback((first: readonly FullMessage[]): void => setPicked(new Map(first.filter(canSelectMessage).map((message) => [getMsgId(message), message]))), []);
  const stop = useCallback((): void => setPicked(null), []);
  const toggle = useCallback((group: readonly FullMessage[]): void => {
    const usable = group.filter(canSelectMessage);
    const isRemoving = usable.every((message) => selectedIds.has(getMsgId(message)));
    if (!isRemoving && new Set([...selectedIds, ...usable.map(getMsgId)]).size > DIRECT_CHAT_LIMITS.selectedMessages) {
      toast(`You can choose up to ${DIRECT_CHAT_LIMITS.selectedMessages} messages.`);
      return;
    }
    setPicked((current) => {
      const next = new Map(current);
      usable.forEach((message) => { if (isRemoving) next.delete(getMsgId(message)); else next.set(getMsgId(message), message); });
      return next;
    });
  }, [selectedIds]);

  // One object until something changes, so the message rows are not drawn again for nothing.
  return useMemo(() => ({ isSelecting: picked !== null, selectedIds, selected, start, toggle, stop }), [picked, selected, selectedIds, start, stop, toggle]);
}
