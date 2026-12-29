import { doc, getDoc, onSnapshot, runTransaction, serverTimestamp, Timestamp, type Unsubscribe } from 'firebase/firestore';
import { db } from '@/lib/firebaseConfig';
import { addPin, matchesSearch, readPins, removePin, type DirectPin } from '@/lib/messaging/directMessages';
import { messagingService, type FullMessage } from '@/lib/messaging/MessagingService';
import { chatDataService } from '@/lib/services/ChatDataService';
import { serverClockService } from '@/lib/services/ServerClockService';

export type DirectChatPins = { pins: DirectPin[]; clearedAt: number };
export type DirectSearchPage = { messages: FullMessage[]; cursor: string | null };

const SEARCH_PAGE_SIZE = 50;
/** Pages read by one search before the reader is asked whether to look further back. */
const SEARCH_PAGES = 8;

const clearTimeOf = (value: unknown, userId: string): number => {
  const time: unknown = typeof value === 'object' && value !== null ? (value as Record<string, unknown>)[userId] : null;
  return time instanceof Timestamp ? time.toMillis() : 0;
};

/** Pinned messages and search of 1:1 chats. */
export class DirectChatService {
  private static instance: DirectChatService;

  public static getInstance(): DirectChatService {
    return this.instance ??= new DirectChatService();
  }

  public subscribeToPins(chatId: string, viewerId: string, onPins: (state: DirectChatPins) => void): Unsubscribe {
    return onSnapshot(doc(db, 'chats', chatId), (chat) => {
      const data = chat.data();
      onPins({ pins: readPins(data?.pinnedMessages, serverClockService.nowSync()), clearedAt: clearTimeOf(data?.clearedAt, viewerId) });
    }, (error) => console.warn('[DirectChatService.subscribeToPins] Error:', error.message));
  }

  /** Pins for both people. `durationMs` 0 means until it is unpinned. */
  public async setPinned(chatId: string, viewerId: string, messageId: string, isPinned: boolean, durationMs = 0): Promise<void> {
    const chatReference = doc(db, 'chats', chatId);
    await runTransaction(db, async (transaction) => {
      const now = serverClockService.nowSync();
      const pins = readPins((await transaction.get(chatReference)).data()?.pinnedMessages, now);
      const pinnedMessages = isPinned ? addPin(pins, { messageId, pinnedBy: viewerId, pinnedAt: now, expiresAt: durationMs > 0 ? now + durationMs : 0 }) : removePin(pins, messageId);
      transaction.update(chatReference, { pinnedMessages, updatedAt: serverTimestamp() });
    });
  }

  public async loadMessage(chatId: string, messageId: string): Promise<FullMessage | null> {
    const snapshot = await getDoc(doc(db, 'chats', chatId, 'messages', messageId));
    return snapshot.exists() ? messagingService.normalizeMessage({ ...snapshot.data(), id: snapshot.id }) : null;
  }

  /** Newest first. `cursor` continues where the search before it stopped. */
  public async search(peerId: string, viewerId: string, words: string, cursor: string | null): Promise<DirectSearchPage> {
    const messages: FullMessage[] = [];
    let next = cursor;
    for (let page = 0; page < SEARCH_PAGES; page += 1) {
      const range = await chatDataService.getMessagePage(peerId, SEARCH_PAGE_SIZE, next);
      range.items.forEach((item) => {
        const message = messagingService.normalizeMessage(item);
        if (message && !message.deletedFor?.includes(viewerId) && matchesSearch(message, words)) messages.push(message);
      });
      next = range.hasMore ? range.nextCursor : null;
      if (!next) break;
    }
    return { messages, cursor: next };
  }
}

export const directChatService = DirectChatService.getInstance();
