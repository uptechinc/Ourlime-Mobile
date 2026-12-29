import type { ChatLocalFile } from '@/lib/hooks/useChatSender';
import type { LocalCacheService } from './LocalCacheService';

type UnsentMessage = { id?: string; localState?: 'pending' | 'failed' };
export type UnsentEntry<TMessage, TContent> = { message: TMessage & { id: string }; content: TContent; localFile?: ChatLocalFile };

type UnsentChat<TMessage, TContent> = { entries: readonly UnsentEntry<TMessage, TContent>[]; listeners: Set<() => void>; loading: Promise<void> | null };

type UnsentMessageStoreOptions<TMessage, TContent> = {
  /** Where they are saved on the phone. */
  namespace: string;
  cache: Pick<LocalCacheService, 'read' | 'write' | 'remove'>;
  /** Puts back what plain text cannot hold, such as stored times. Null for one that cannot be read. */
  revive?: (saved: UnsentEntry<TMessage, TContent>) => UnsentEntry<TMessage, TContent> | null;
};

const UNSENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Messages of one kind of chat that are not sent yet. They stay on this phone, per person and chat, until they are sent or deleted. */
export class UnsentMessageStore<TMessage extends UnsentMessage, TContent> {
  private readonly chats = new Map<string, UnsentChat<TMessage, TContent>>();

  public constructor(private readonly options: UnsentMessageStoreOptions<TMessage, TContent>) {}

  /** The same array until something changes. */
  public list(userId: string, chatId: string): readonly UnsentEntry<TMessage, TContent>[] {
    return this.chat(userId, chatId).entries;
  }

  public subscribe(userId: string, chatId: string, listener: () => void): () => void {
    const { listeners } = this.chat(userId, chatId);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }

  /** Brings back what was kept before the app was closed. */
  public load(userId: string, chatId: string): Promise<void> {
    const { namespace, cache, revive } = this.options;
    const chat = this.chat(userId, chatId);
    chat.loading ??= cache.read<UnsentEntry<TMessage, TContent>[]>(userId, namespace, chatId).then((saved) => {
      if (!saved || saved.isExpired) return;
      const known = new Set(chat.entries.map(({ message }) => message.id));
      const earlier = saved.data.filter(({ message }) => !known.has(message.id)).flatMap((entry) => (revive ? revive(entry) ?? [] : entry));
      this.set(userId, chatId, [...earlier, ...chat.entries], false);
    }).catch((error: unknown) => {
      console.warn(`[UnsentMessageStore.load:${namespace}] Error:`, error instanceof Error ? error.message : 'not loaded');
    });
    return chat.loading;
  }

  public keep(userId: string, chatId: string, entry: UnsentEntry<TMessage, TContent>): void {
    const { entries } = this.chat(userId, chatId);
    this.set(userId, chatId, [...entries.filter(({ message }) => message.id !== entry.message.id), entry], true);
  }

  public drop(userId: string, chatId: string, messageIds: readonly string[]): void {
    const { entries } = this.chat(userId, chatId);
    const left = entries.filter(({ message }) => !messageIds.includes(message.id));
    if (left.length !== entries.length) this.set(userId, chatId, left, true);
  }

  /** The chat was deleted: the ones that were not sent go too, also those of an earlier visit. One still going out stays. */
  public async dropFailed(userId: string, chatId: string): Promise<void> {
    await this.load(userId, chatId);
    this.drop(userId, chatId, this.list(userId, chatId).filter(({ message }) => message.localState === 'failed').map(({ message }) => message.id));
  }

  private chat(userId: string, chatId: string): UnsentChat<TMessage, TContent> {
    const key = `${userId}:${chatId}`;
    const known = this.chats.get(key);
    if (known) return known;
    const created: UnsentChat<TMessage, TContent> = { entries: [], listeners: new Set(), loading: null };
    this.chats.set(key, created);
    return created;
  }

  private set(userId: string, chatId: string, entries: readonly UnsentEntry<TMessage, TContent>[], isSaved: boolean): void {
    const chat = this.chat(userId, chatId);
    chat.entries = entries;
    chat.listeners.forEach((listener) => listener());
    if (isSaved) void this.save(userId, chatId);
  }

  private async save(userId: string, chatId: string): Promise<void> {
    const { namespace, cache } = this.options;
    // What an earlier visit left is read first, so it is not written over.
    await this.load(userId, chatId);
    const { entries } = this.chat(userId, chatId);
    try {
      if (entries.length === 0) { await cache.remove(userId, namespace, chatId); return; }
      // One that was still going out when the app closed did not arrive, or its saved copy replaces this one.
      const saved = entries.map((entry) => ({ ...entry, message: { ...entry.message, localState: 'failed' } }));
      await cache.write(userId, namespace, chatId, saved, { expiresAt: Date.now() + UNSENT_TTL_MS });
    } catch (error: unknown) {
      console.warn(`[UnsentMessageStore.save:${namespace}] Error:`, error instanceof Error ? error.message : 'not saved');
    }
  }
}
