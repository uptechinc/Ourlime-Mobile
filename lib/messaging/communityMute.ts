import type { CommunityChatItem } from './chatList';

/** When the mute of each chat ends, by chat id. */
export type OwnMutes = { [chatId: string]: number };
type UnmutePlan = { unmute: string[]; keep: { chatId: string; name: string; mutedUntil: number }[] };

/** The mutes set on single chats, as they are before all chats are muted. */
export const ownMutesOf = (items: readonly CommunityChatItem[]): OwnMutes => Object.fromEntries(items.filter((item) => item.isMuted).map((item) => [item.chat.chatId, item.chat.mutedUntil]));

/** What "Unmute all" does: a chat that had its own mute before "Mute all" gets that back while it still runs. */
export function planUnmuteAll(items: readonly CommunityChatItem[], ownMutes: OwnMutes, now: number): UnmutePlan {
  const keep = items
    .filter((item) => item.isMuted && (ownMutes[item.chat.chatId] ?? 0) > now)
    .map((item) => ({ chatId: item.chat.chatId, name: item.chat.name, mutedUntil: ownMutes[item.chat.chatId] ?? 0 }));
  // With only such chats the button would do nothing.
  if (keep.length === items.length) return { unmute: items.map((item) => item.chat.chatId), keep: [] };
  const kept = new Set(keep.map((chat) => chat.chatId));
  return { unmute: items.map((item) => item.chat.chatId).filter((chatId) => !kept.has(chatId)), keep };
}
