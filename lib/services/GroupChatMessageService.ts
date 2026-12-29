import {
  collection,
  doc,
  documentId,
  getDoc,
  getDocsFromServer,
  limit,
  onSnapshot,
  orderBy,
  query,
  startAfter,
  Timestamp,
  where,
  type QueryConstraint,
  type QueryDocumentSnapshot,
  type DocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebaseConfig';
import type { SystemLinePage } from '@/lib/chat/groupMemberChanges';
import { mergeGroupMessages, type GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { mapGroupMessage } from './GroupChatMapper';
import { localCacheService } from './LocalCacheService';

const RECENT_LIMIT = 50;
const PAGE_LIMIT = 30;
const WINDOW_SIDE_LIMIT = 20;
const SYSTEM_LINE_PAGE = 50;
const LATEST_CACHE = 'groupChatLatest';
const LATEST_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const LATEST_CACHE_CHATS = 100;

/** A run of messages, oldest first, and where the next page in the same direction starts. */
export type GroupMessageRange = { messages: GroupTimelineMessage[]; cursor: string | null; hasMore: boolean };

/** The messages around one message, with a cursor each way. */
export type GroupMessageWindow = {
  messages: GroupTimelineMessage[];
  targetId: string;
  olderCursor: string | null;
  hasOlder: boolean;
  newerCursor: string | null;
  hasNewer: boolean;
};

type Direction = 'older' | 'newer';

/** A place in the chat: the stored time (to the nanosecond) and the id, so messages of the same moment aren't skipped. */
const cursorOf = (message: DocumentSnapshot): string | null => {
  const timestamp: unknown = message.get('timestamp');
  return timestamp instanceof Timestamp ? `${timestamp.seconds}:${timestamp.nanoseconds}:${message.id}` : null;
};

const readCursor = (cursor: string): { timestamp: Timestamp; messageId: string } => {
  const [seconds, nanoseconds, ...id] = cursor.split(':');
  return { timestamp: new Timestamp(Number(seconds), Number(nanoseconds)), messageId: id.join(':') };
};

/**
 * Reads of groupChats/{chatId}/messages. `clearedAt` (milliseconds, 0 for never) is the person's own "Clear chat" time:
 * older messages are not even loaded.
 */
export class GroupChatMessageService {
  private static instance: GroupChatMessageService;

  private constructor() {}

  public static getInstance(): GroupChatMessageService {
    if (!GroupChatMessageService.instance) GroupChatMessageService.instance = new GroupChatMessageService();
    return GroupChatMessageService.instance;
  }

  /** The newest 50. */
  public async loadLatest(chatId: string, clearedAt: number): Promise<GroupMessageRange> {
    return this.page(chatId, clearedAt, 'older', null, RECENT_LIMIT);
  }

  public async loadOlder(chatId: string, clearedAt: number, cursor: string): Promise<GroupMessageRange> {
    return this.page(chatId, clearedAt, 'older', cursor, PAGE_LIMIT);
  }

  public async loadNewer(chatId: string, clearedAt: number, cursor: string): Promise<GroupMessageRange> {
    return this.page(chatId, clearedAt, 'newer', cursor, PAGE_LIMIT);
  }

  /** The messages around one message; null when it is gone, or this person cleared or hid it. */
  public async loadAround(chatId: string, clearedAt: number, messageId: string): Promise<GroupMessageWindow | null> {
    const target = await getDoc(doc(db, 'groupChats', chatId, 'messages', messageId));
    const cursor = target.exists() ? cursorOf(target) : null;
    if (!cursor) return null;
    const message = this.map(target);
    if (message.timestamp <= clearedAt || message.deletedFor?.includes(auth.currentUser?.uid ?? '')) return null;
    const [older, newer] = await Promise.all([
      this.page(chatId, clearedAt, 'older', cursor, WINDOW_SIDE_LIMIT),
      this.page(chatId, clearedAt, 'newer', cursor, WINDOW_SIDE_LIMIT),
    ]);
    return {
      messages: mergeGroupMessages([...older.messages, message], newer.messages),
      targetId: message.id,
      olderCursor: older.cursor ?? cursor,
      hasOlder: older.hasMore,
      newerCursor: newer.cursor ?? cursor,
      hasNewer: newer.hasMore,
    };
  }

  public async loadMessage(chatId: string, messageId: string): Promise<GroupTimelineMessage | null> {
    const snapshot = await getDoc(doc(db, 'groupChats', chatId, 'messages', messageId));
    return snapshot.exists() ? this.map(snapshot) : null;
  }

  /** One page of the grey lines (who joined, was added, left), newest first. Index: messages by type, then timestamp descending. */
  public async loadSystemLines(chatId: string, clearedAt: number, cursor: string | null): Promise<SystemLinePage<string>> {
    const page = await this.page(chatId, clearedAt, 'older', cursor, SYSTEM_LINE_PAGE, [where('type', '==', 'system')]);
    return { lines: page.messages.reverse(), cursor: page.hasMore ? page.cursor : null };
  }

  /**
   * The newest 50, live. Unchanged messages keep the same object. `removedIds`: messages deleted outright (an undone
   * import), not those that only moved past the newest 50.
   */
  public subscribeRecent(
    chatId: string,
    clearedAt: number,
    onMessages: (messages: GroupTimelineMessage[], removedIds: string[]) => void,
    onError: (error: Error) => void,
  ): Unsubscribe {
    const known = new Map<string, GroupTimelineMessage>();
    const recent = query(this.messages(chatId), ...this.visibleSince(clearedAt), orderBy('timestamp', 'desc'), limit(RECENT_LIMIT));
    return onSnapshot(recent, (snapshot) => {
      const gone: GroupTimelineMessage[] = [];
      snapshot.docChanges().forEach((change) => {
        const previous = known.get(change.doc.id);
        if (change.type !== 'removed') known.set(change.doc.id, this.map(change.doc));
        else if (previous) {
          known.delete(change.doc.id);
          gone.push(previous);
        }
      });
      const messages = mergeGroupMessages([], [...known.values()]);
      const isFull = messages.length >= RECENT_LIMIT;
      const oldestTime = messages[0]?.timestamp ?? 0;
      onMessages(messages, gone.filter((message) => !isFull || message.timestamp > oldestTime).map((message) => message.id));
    }, (error) => onError(error));
  }

  /** The newest messages saved on this phone, for opening the chat at once and with no connection. */
  public async getCachedLatest(chatId: string, clearedAt: number): Promise<GroupMessageRange | null> {
    const userId = auth.currentUser?.uid;
    if (!userId) return null;
    const cached = await localCacheService.read<GroupMessageRange>(userId, LATEST_CACHE, chatId);
    if (!cached || cached.isExpired) return null;
    return { ...cached.data, messages: cached.data.messages.filter((message) => message.timestamp > clearedAt) };
  }

  /** Messages still sending or not sent are left out. When only the newest are kept, the cursor is for an older one and goes too. */
  public async keepLatest(chatId: string, range: GroupMessageRange): Promise<void> {
    const userId = auth.currentUser?.uid;
    if (!userId) return;
    const saved = range.messages.filter((message) => !message.localState);
    const messages = saved.slice(-RECENT_LIMIT);
    await localCacheService.write<GroupMessageRange>(userId, LATEST_CACHE, chatId, { messages, ...(saved.length > RECENT_LIMIT ? { cursor: null, hasMore: true } : { cursor: range.cursor, hasMore: range.hasMore }) }, { expiresAt: Date.now() + LATEST_CACHE_TTL_MS });
    await localCacheService.prune({ userId, namespace: LATEST_CACHE, maximumRecords: LATEST_CACHE_CHATS });
  }

  /** After leaving a chat, or when it was deleted: nothing of it stays on the phone. */
  public async forgetLatest(chatId: string): Promise<void> {
    const userId = auth.currentUser?.uid;
    if (userId) await localCacheService.remove(userId, LATEST_CACHE, chatId);
  }

  private messages(chatId: string) {
    return collection(db, 'groupChats', chatId, 'messages');
  }

  // clearedAt is in whole milliseconds while stored times are finer, so everything inside that millisecond is hidden too.
  private visibleSince(clearedAt: number): QueryConstraint[] {
    return clearedAt > 0 ? [where('timestamp', '>=', Timestamp.fromMillis(clearedAt + 1))] : [];
  }

  private async page(chatId: string, clearedAt: number, direction: Direction, cursor: string | null, size: number, filters: readonly QueryConstraint[] = []): Promise<GroupMessageRange> {
    const order = direction === 'older' ? 'desc' : 'asc';
    const start = cursor ? readCursor(cursor) : null;
    // From the server only: with no connection, a normal read answers "no messages" instead of failing.
    const snapshot = await getDocsFromServer(query(
      this.messages(chatId),
      ...filters,
      ...this.visibleSince(clearedAt),
      orderBy('timestamp', order),
      orderBy(documentId(), order),
      ...(start ? [startAfter(start.timestamp, start.messageId)] : []),
      limit(size + 1),
    ));
    const documents = snapshot.docs.slice(0, size);
    const last = documents[documents.length - 1];
    return {
      messages: mergeGroupMessages([], documents.map((message) => this.map(message))),
      cursor: last ? cursorOf(last) : null,
      hasMore: snapshot.size > size,
    };
  }

  private map(message: QueryDocumentSnapshot | DocumentSnapshot): GroupTimelineMessage {
    return mapGroupMessage(message.id, message.data());
  }
}

export const groupChatMessageService = GroupChatMessageService.getInstance();
