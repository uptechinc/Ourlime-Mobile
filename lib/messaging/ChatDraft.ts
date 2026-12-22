import { useCallback, useSyncExternalStore } from 'react';
import type { UserProfile } from '@/lib/services/AuthService';

type ChatDraftListener = () => void;
type ChatDraftUpdate = string | ((current: string) => string);

/**
 * The text being typed in a chat. It lives outside the chat screen's React state, so a keystroke redraws only the
 * parts that show the text (the input, the send button when it appears or goes, the link preview), not the whole
 * screen and its message list.
 */
export class ChatDraft {
  private text = '';
  private readonly listeners = new Set<ChatDraftListener>();

  public get = (): string => this.text;

  public set = (update: ChatDraftUpdate): void => {
    const next = typeof update === 'function' ? update(this.text) : update;
    if (next === this.text) return;
    this.text = next;
    this.listeners.forEach((listener) => listener());
  };

  public subscribe = (listener: ChatDraftListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
}

/** Reads part of the draft; the caller redraws only when what `select` returns changes (keep it a plain value). */
export function useChatDraftValue<T extends string | number | boolean | null>(draft: ChatDraft, select: (text: string) => T): T {
  const getSnapshot = useCallback(() => select(draft.get()), [draft, select]);
  return useSyncExternalStore(draft.subscribe, getSnapshot, getSnapshot);
}

// Fields of a conversation-list entry that change with every message; the chat screen doesn't show them.
const CONVERSATION_ONLY_FIELDS = new Set(['lastMessage', 'lastMessageSenderId', 'lastMessageTime', 'lastMessageReadByPeer', 'unreadCount', 'isOnline', 'isPinned', 'isArchived', 'isMuted', 'mutedUntil']);

function profileFields(profile: UserProfile): string {
  return JSON.stringify(Object.entries(profile).filter(([key]) => !CONVERSATION_ONLY_FIELDS.has(key)));
}

/**
 * True when two copies of a friend's profile show the same thing in a chat. The conversation list hands out a new
 * copy whenever its last-message preview changes; keeping the old one stops every message bubble redrawing.
 */
export function isSameChatProfile(previous: UserProfile, next: UserProfile): boolean {
  if (previous === next) return true;
  return previous.uid === next.uid && profileFields(previous) === profileFields(next);
}
