import type { ChatLocalFile } from '@/lib/hooks/useChatSender';
import type { GroupOutgoingContent } from '@/lib/hooks/useGroupChatSender';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { localCacheService } from './LocalCacheService';

export type UnsentGroupMessage = { message: GroupTimelineMessage; content: GroupOutgoingContent; localFile?: ChatLocalFile };

type UnsentChat = { entries: readonly UnsentGroupMessage[]; listeners: Set<() => void>; loading: Promise<void> | null };

const UNSENT_CACHE = 'groupChatUnsent';
const UNSENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Community chat messages that are not sent yet. They stay on this phone, per person and chat, until they are sent or deleted. */
export class UnsentGroupMessageService {
  private static instance: UnsentGroupMessageService;
  private readonly chats = new Map<string, UnsentChat>();

  private constructor() {}

  public static getInstance(): UnsentGroupMessageService {
    if (!UnsentGroupMessageService.instance) UnsentGroupMessageService.instance = new UnsentGroupMessageService();
    return UnsentGroupMessageService.instance;
  }

  /** The same array until something changes. */
  public list(userId: string, chatId: string): readonly UnsentGroupMessage[] {
    return this.chat(userId, chatId).entries;
  }

  public subscribe(userId: string, chatId: string, listener: () => void): () => void {
    const { listeners } = this.chat(userId, chatId);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }

  /** Brings back what was kept before the app was closed. */
  public load(userId: string, chatId: string): Promise<void> {
    const chat = this.chat(userId, chatId);
    chat.loading ??= localCacheService.read<UnsentGroupMessage[]>(userId, UNSENT_CACHE, chatId).then((saved) => {
      if (!saved || saved.isExpired) return;
      const known = new Set(chat.entries.map(({ message }) => message.id));
      this.set(userId, chatId, [...saved.data.filter(({ message }) => !known.has(message.id)), ...chat.entries], false);
    }).catch((error: unknown) => {
      console.warn('[UnsentGroupMessageService.load] Error:', error instanceof Error ? error.message : 'not loaded');
    });
    return chat.loading;
  }

  public keep(userId: string, chatId: string, entry: UnsentGroupMessage): void {
    const { entries } = this.chat(userId, chatId);
    this.set(userId, chatId, [...entries.filter(({ message }) => message.id !== entry.message.id), entry], true);
  }

  public drop(userId: string, chatId: string, messageIds: readonly string[]): void {
    const { entries } = this.chat(userId, chatId);
    const left = entries.filter(({ message }) => !messageIds.includes(message.id));
    if (left.length !== entries.length) this.set(userId, chatId, left, true);
  }

  private chat(userId: string, chatId: string): UnsentChat {
    const key = `${userId}:${chatId}`;
    const known = this.chats.get(key);
    if (known) return known;
    const created: UnsentChat = { entries: [], listeners: new Set(), loading: null };
    this.chats.set(key, created);
    return created;
  }

  private set(userId: string, chatId: string, entries: readonly UnsentGroupMessage[], isSaved: boolean): void {
    const chat = this.chat(userId, chatId);
    chat.entries = entries;
    chat.listeners.forEach((listener) => listener());
    if (isSaved) void this.save(userId, chatId);
  }

  private async save(userId: string, chatId: string): Promise<void> {
    // What an earlier visit left is read first, so it is not written over.
    await this.load(userId, chatId);
    const { entries } = this.chat(userId, chatId);
    try {
      if (entries.length === 0) { await localCacheService.remove(userId, UNSENT_CACHE, chatId); return; }
      // One that was still going out when the app closed did not arrive, or its saved copy replaces this one.
      const saved = entries.map((entry): UnsentGroupMessage => ({ ...entry, message: { ...entry.message, localState: 'failed' } }));
      await localCacheService.write(userId, UNSENT_CACHE, chatId, saved, { expiresAt: Date.now() + UNSENT_TTL_MS });
    } catch (error: unknown) {
      console.warn('[UnsentGroupMessageService.save] Error:', error instanceof Error ? error.message : 'not saved');
    }
  }
}

export const unsentGroupMessageService = UnsentGroupMessageService.getInstance();
