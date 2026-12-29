import { useEffect, useMemo, useState } from 'react';
import type { FullMessage } from '@/lib/messaging/MessagingService';
import { directChatService, type DirectChatPins } from '@/lib/services/DirectChatService';

type PinState = DirectChatPins & { chatId: string };

// setTimeout takes at most this many milliseconds (about 24 days).
const LONGEST_TIMER_MS = 2_147_483_647;

/** The pinned messages this person can still open, newest pin first. `messages` are the ones already loaded. */
export function useDirectPins(chatId: string, viewerId: string, messages: readonly FullMessage[]): FullMessage[] {
  const [state, setState] = useState<PinState>({ chatId: '', pins: [], clearedAt: 0 });
  // null: looked up and gone.
  const [fetched, setFetched] = useState<{ [messageId: string]: FullMessage | null }>({});
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!viewerId || !chatId) return;
    return directChatService.subscribeToPins(chatId, viewerId, (next) => setState({ ...next, chatId }));
  }, [chatId, viewerId]);

  // A pin leaves the bar the moment its time is over.
  const nextEnd = Math.min(...state.pins.filter((pin) => pin.expiresAt > now).map((pin) => pin.expiresAt));
  useEffect(() => {
    if (!Number.isFinite(nextEnd)) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.min(Math.max(nextEnd - Date.now(), 0) + 50, LONGEST_TIMER_MS));
    return () => clearTimeout(timer);
  }, [nextEnd, now]);

  const pinnedIds = useMemo(() => (
    state.chatId === chatId ? state.pins.filter((pin) => pin.expiresAt === 0 || pin.expiresAt > now).map((pin) => pin.messageId) : []
  ), [chatId, now, state]);
  const loaded = useMemo(() => new Map(messages.flatMap((message) => (message.id && pinnedIds.includes(message.id) ? [[message.id, message] as const] : []))), [messages, pinnedIds]);
  const missingKey = pinnedIds.filter((id) => !loaded.has(id) && fetched[id] === undefined).join(',');

  useEffect(() => {
    if (!missingKey) return;
    let isCurrent = true;
    missingKey.split(',').forEach((messageId) => {
      directChatService.loadMessage(chatId, messageId)
        .then((message) => { if (isCurrent) setFetched((current) => ({ ...current, [messageId]: message })); })
        .catch((error: unknown) => console.warn('[useDirectPins] Error:', error instanceof Error ? error.message : 'pinned message not loaded'));
    });
    return () => { isCurrent = false; };
  }, [chatId, missingKey]);

  return useMemo(() => pinnedIds.flatMap((id) => {
    const message = loaded.get(id) ?? fetched[id];
    return !message || message.isDeletedForEveryone || message.deletedFor?.includes(viewerId) || message.timestamp.toMillis() <= state.clearedAt ? [] : [message];
  }), [fetched, loaded, pinnedIds, state.clearedAt, viewerId]);
}
