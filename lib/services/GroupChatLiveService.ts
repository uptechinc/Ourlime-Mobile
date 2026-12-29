import { collection, doc, limit, onSnapshot, orderBy, query, type Unsubscribe } from 'firebase/firestore';
import { auth, db } from '@/lib/firebaseConfig';
import { GROUP_CHAT_LIMITS, type GroupAnnouncementReply, type GroupCall, type GroupChat, type GroupChatMember, type GroupChatSummary } from '@/lib/types/groupChat';
import { groupChatTime, mapAnnouncementReply, mapGroupCall, mapGroupChat, mapGroupMember, mapGroupSummary } from './GroupChatMapper';
import { GROUP_CHATS_CACHE } from './GroupChatService';
import { localCacheService } from './LocalCacheService';

const CHAT_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const ROW_LIMIT = 200;
const TYPING_LIMIT = 20;
/** As many as the rules allow in one read. */
const REPLY_LIMIT = 100;
/** How long to wait for the server's list of people before showing the one on the phone. */
const SAVED_MEMBERS_DELAY_MS = 1_500;

export type GroupTypingPing = { userId: string; at: number };

const asError = (error: unknown): Error => (error instanceof Error ? error : new Error('Live updates are unavailable.'));

/** Live reads of a community chat (firestore.rules allow them to its members): the chat, its people, who is typing, and my rows. */
export class GroupChatLiveService {
  private static instance: GroupChatLiveService;

  private constructor() {}

  public static getInstance(): GroupChatLiveService {
    if (!GroupChatLiveService.instance) GroupChatLiveService.instance = new GroupChatLiveService();
    return GroupChatLiveService.instance;
  }

  /** The person's chat-list rows, latest activity first. */
  public subscribeRows(userId: string, onRows: (rows: GroupChatSummary[]) => void, onError: (error: Error) => void): Unsubscribe {
    const rowsQuery = query(collection(db, 'users', userId, 'groupChatSummaries'), orderBy('lastActivityAt', 'desc'), limit(ROW_LIMIT));
    let isSynced = false;
    // Metadata changes too: without them, a copy from the phone that turns out to be up to date is never followed by another.
    return onSnapshot(rowsQuery, { includeMetadataChanges: true }, (snapshot) => {
      // With no connection the first answer is empty or partial; it must not replace the rows saved on the phone.
      if (!isSynced && snapshot.metadata.fromCache) return;
      if (isSynced && snapshot.docChanges().length === 0) return;
      isSynced = true;
      onRows(snapshot.docs.map((row) => mapGroupSummary(row.id, row.data())));
    }, (error) => onError(asError(error)));
  }

  /** One of the person's rows; null when they are not in the chat. */
  public subscribeRow(userId: string, chatId: string, onRow: (row: GroupChatSummary | null) => void, onError: (error: Error) => void): Unsubscribe {
    return onSnapshot(doc(db, 'users', userId, 'groupChatSummaries', chatId), (snapshot) => {
      // Offline, a row this phone never read looks missing; wait for the server before saying so.
      if (!snapshot.exists() && snapshot.metadata.fromCache) return;
      onRow(snapshot.exists() ? mapGroupSummary(snapshot.id, snapshot.data()) : null);
    }, (error) => onError(asError(error)));
  }

  /** The chat itself; null when it was deleted. Each copy is kept on the phone for getCachedChat. */
  public subscribeChat(chatId: string, onChat: (chat: GroupChat | null) => void, onError: (error: Error) => void): Unsubscribe {
    return onSnapshot(doc(db, 'groupChats', chatId), (snapshot) => {
      if (!snapshot.exists() && snapshot.metadata.fromCache) return;
      const chat = snapshot.exists() ? mapGroupChat(snapshot.id, snapshot.data()) : null;
      if (chat) this.keepChat(chat);
      onChat(chat);
    }, (error) => onError(asError(error)));
  }

  public async getCachedChat(chatId: string): Promise<GroupChat | null> {
    const userId = auth.currentUser?.uid;
    if (!userId) return null;
    const cached = await localCacheService.read<GroupChat>(userId, GROUP_CHATS_CACHE, `chat:${chatId}`);
    // A call that went on when it was saved is probably over.
    return cached && !cached.isExpired ? { ...cached.data, ongoingCall: undefined } : null;
  }

  /** Who is in the group's call; null when there is none. */
  public subscribeCall(chatId: string, onCall: (call: GroupCall | null) => void, onError: (error: Error) => void): Unsubscribe {
    return onSnapshot(doc(db, 'groupChats', chatId, 'calls', 'current'), (snapshot) => {
      if (!snapshot.exists() && snapshot.metadata.fromCache) return;
      onCall(snapshot.exists() ? mapGroupCall(chatId, snapshot.data()) : null);
    }, (error) => onError(asError(error)));
  }

  /** Everyone in the chat, by name. Unchanged people keep the same object, so their rows don't redraw. */
  public subscribeMembers(chatId: string, onMembers: (members: GroupChatMember[]) => void, onError: (error: Error) => void): Unsubscribe {
    const known = new Map<string, GroupChatMember>();
    let isSynced = false;
    let savedTimer: ReturnType<typeof setTimeout> | null = null;
    const stopWaiting = (): void => { if (savedTimer) clearTimeout(savedTimer); };
    const show = (): void => onMembers([...known.values()].sort((left, right) => left.name.localeCompare(right.name)));
    const unsubscribe = onSnapshot(query(collection(db, 'groupChats', chatId, 'members'), limit(GROUP_CHAT_LIMITS.membersPerChat)), { includeMetadataChanges: true }, (snapshot) => {
      const changes = snapshot.docChanges();
      changes.forEach((change) => {
        if (change.type === 'removed') known.delete(change.doc.id);
        else known.set(change.doc.id, mapGroupMember(change.doc.id, change.doc.data()));
      });
      stopWaiting();
      // The first answer from the phone can be a part of the list, so the server's gets a moment to follow.
      if (!isSynced && snapshot.metadata.fromCache) {
        if (known.size > 0) savedTimer = setTimeout(show, SAVED_MEMBERS_DELAY_MS);
        return;
      }
      if (isSynced && changes.length === 0) return;
      isSynced = true;
      show();
    }, (error) => {
      stopWaiting();
      onError(asError(error));
    });
    return () => {
      stopWaiting();
      unsubscribe();
    };
  }

  /** The latest typing ping of each other person. */
  public subscribeTyping(chatId: string, onTyping: (pings: GroupTypingPing[]) => void): Unsubscribe {
    const viewerId = auth.currentUser?.uid;
    return onSnapshot(query(collection(db, 'groupChats', chatId, 'typing'), limit(TYPING_LIMIT)), (snapshot) => {
      onTyping(snapshot.docs
        .map((ping) => ({ userId: ping.id, at: groupChatTime(ping.data({ serverTimestamps: 'estimate' }).at) }))
        .filter((ping) => ping.userId !== viewerId && ping.at > 0));
    }, () => onTyping([]));
  }

  /** The newest replies to one announcement, oldest first. */
  public subscribeAnnouncementReplies(chatId: string, messageId: string, onReplies: (replies: GroupAnnouncementReply[]) => void, onError: (error: Error) => void): Unsubscribe {
    const replies = query(collection(db, 'groupChats', chatId, 'messages', messageId, 'announcementReplies'), orderBy('timestamp', 'desc'), limit(REPLY_LIMIT));
    let isSynced = false;
    // Metadata changes too: without them, an empty copy from the phone that turns out to be right is never followed by another.
    return onSnapshot(replies, { includeMetadataChanges: true }, (snapshot) => {
      if (snapshot.empty && snapshot.metadata.fromCache) return;
      if (isSynced && snapshot.docChanges().length === 0) return;
      isSynced = true;
      onReplies(snapshot.docs.map((reply) => mapAnnouncementReply(reply.id, reply.data())).reverse());
    }, (error) => onError(asError(error)));
  }

  private keepChat(chat: GroupChat): void {
    const userId = auth.currentUser?.uid;
    if (!userId) return;
    void localCacheService.write(userId, GROUP_CHATS_CACHE, `chat:${chat.id}`, chat, { expiresAt: Date.now() + CHAT_CACHE_TTL_MS });
  }
}

export const groupChatLiveService = GroupChatLiveService.getInstance();
