import {
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  documentId,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  increment,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  startAfter,
  startAt,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type CollectionReference,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type QueryConstraint,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebaseConfig';
import { communityDataService } from './CommunityDataService';
import { sharedContentMessageService } from './SharedContentMessageService';
import { appServerService } from './AppServerService';
import { chatClearTime, hasSeenWholeChat, laterTime, newestTime } from './ChatClearRules';
import { serverClockService } from './ServerClockService';
import { nativeChatWriteService } from './NativeChatWriteService';
import { privateProfileService } from './PrivateProfileService';
import { applyReaction, contactSummary, DELETED_CONTENT_FIELDS, DELETED_MESSAGE_TEXT, locationSummary, type DirectContact, type DirectLocation, type ReactionMap } from '@/lib/messaging/directMessages';

export type ChatFriendRecord = {
  id: string;
  firstName: string;
  lastName: string;
  userName: string;
  profileImage: string | null;
  unreadCount: number;
  lastMessage: string;
  lastMessageSenderId?: string;
  lastMessageTime: Timestamp | null;
  isOnline: boolean;
  isPinned: boolean;
  isArchived: boolean;
  isMuted: boolean;
  mutedUntil: number | null;
};

export type ChatFriendsPage = { items: ChatFriendRecord[]; nextCursor: string | null };

export type ChatMessagePage = {
  items: DocumentData[];
  nextCursor: string | null;
  hasMore: boolean;
  clearedAt: number | null;
};

/** Messages around one message (for jumping to a reply's original), oldest first. */
export type ChatMessageWindow = {
  items: DocumentData[];
  targetIndex: number;
  olderCursor: string | null;
  hasOlder: boolean;
  newerCursor: string | null;
  hasNewer: boolean;
  clearedAt: number | null;
};

export type MessageWindowTarget = {
  messageId?: string;
  timestampSeconds?: number;
  senderId?: string;
};

type MessagePageContext = {
  clearedAt: Timestamp | null;
  clearedAtMillis: number | null;
  allLegacyMessages: DocumentData[];
  messagesCollection: CollectionReference;
};

/** Messages loaded on each side of a jump target. */
const MESSAGE_WINDOW_HALF = 20;
/** Newer-page cursor meaning "the oldest messages in the messages subcollection" (after the old array ran out). */
const NEWER_HEAD_CURSOR = 'head:';

export type OutgoingMessage = {
  receiverId: string;
  message: string;
  replyTo?: unknown;
  attachment?: { fileName: string } & Record<string, unknown>;
  stickerData?: Record<string, unknown>;
  voiceNoteData?: Record<string, unknown>;
  isForwarded?: boolean;
  /** Photos and videos sent together share one. */
  albumId?: string;
  /** The card of a shared place or profile; `message` says the same with a link. */
  location?: DirectLocation;
  contact?: DirectContact;
  /** The id and time of the copy already on screen, so the saved message replaces it. */
  messageId?: string;
  timestampMillis?: number;
};

/** The profiles a send reads, or undefined where a document is missing. */
type SendProfiles = {
  sender: DocumentData | undefined;
  receiver: DocumentData | undefined;
  senderPrivate: DocumentData | undefined;
};

// How long a send reuses the profiles it read: messages sent in a row skip the read.
const SEND_PROFILE_CACHE_MS = 30_000;

// Mark-as-read updates at most this many messages per batch (Firestore allows 500 writes per batch).
const READ_BATCH_SIZE = 400;
const READ_MAX_BATCHES = 25;

// Deleting a chat also marks this many of its newest messages as deleted for the member (500 writes per transaction).
const CLEAR_MARK_LIMIT = 300;
/** Newer messages read at a time while a chat is deleted. */
const CLEAR_NEWER_PAGE_SIZE = 50;
/** Tries before giving up when messages keep arriving during a delete. */
const CLEAR_MAX_ATTEMPTS = 6;

export type ConversationAction = 'read' | 'unread' | 'archive' | 'unarchive' | 'pin' | 'unpin' | 'mute' | 'unmute';

export type MessageAction =
  | { action: 'react'; chatId: string; messageId?: string; timestampSeconds?: number; emoji: string }
  | { action: 'edit'; chatId: string; messageId?: string; timestampSeconds?: number; message: string }
  | { action: 'delete'; chatId: string; messageId?: string; timestampSeconds?: number; deleteForEveryone: boolean };

function isSameTime(left: unknown, right: unknown): boolean {
  return left instanceof Timestamp && right instanceof Timestamp ? left.isEqual(right) : left === right;
}

/** What deleting a chat did: messages up to clearedAt (ms, null for an empty chat) are hidden. */
export type ChatClearResult = {
  clearedAt: number | null;
  /** A message arrived during the delete, so the chat stays in the list. */
  hasNewerMessage: boolean;
};

type FriendshipPhase = 'userId1' | 'userId2';
type FriendsCursor = { phase: FriendshipPhase; afterId: string | null };
type MessageType = 'text' | 'attachment' | 'sticker' | 'voiceNote' | 'system';

const CHAT_FRIEND_PAGE_SIZE = 20;
const ONLINE_WINDOW_MS = 2 * 60 * 1000;
const EDIT_WINDOW_MS = 20 * 60 * 1000;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const readString = (value: unknown): string => (typeof value === 'string' ? value : '');
const readStringList = (value: unknown): string[] => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []);
const readMillis = (value: unknown): number | null => {
  if (value instanceof Timestamp) return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value).getTime();
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};
const readSeconds = (value: unknown): number => {
  if (value instanceof Timestamp) return value.seconds;
  if (!isRecord(value)) return 0;
  if (typeof value.seconds === 'number') return value.seconds;
  return typeof value._seconds === 'number' ? value._seconds : 0;
};
const compareNewestFirst = (left: DocumentData, right: DocumentData): number => {
  const leftTime = left.timestamp instanceof Timestamp ? left.timestamp : null;
  const rightTime = right.timestamp instanceof Timestamp ? right.timestamp : null;
  const secondsDelta = (rightTime?.seconds ?? 0) - (leftTime?.seconds ?? 0);
  return secondsDelta !== 0 ? secondsDelta : (rightTime?.nanoseconds ?? 0) - (leftTime?.nanoseconds ?? 0);
};
const createMessageId = (): string => {
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
};

/**
 * One-to-one chat for the app, reading and writing Firestore directly with the same logic as the website's
 * /api/chat/friends, /api/messaging and /api/messaging/actions routes.
 * The receiver's push notification is sent through the app's own sendMessagePush function.
 */
export class ChatDataService {
  private static instance: ChatDataService;
  /** Message ID per failed send (by content), reused when the same message is sent again. */
  private readonly pendingSendIds = new Map<string, string>();
  private readonly sendProfileCache = new Map<string, { senderId: string; readAt: number; profiles: SendProfiles }>();

  private constructor() {}

  public static getInstance(): ChatDataService {
    if (!ChatDataService.instance) ChatDataService.instance = new ChatDataService();
    return ChatDataService.instance;
  }

  /** A new message id, the same kind sendMessage creates. */
  public newMessageId(): string {
    return createMessageId();
  }

  /** The time a message sent now is stored with (corrected to the server's clock). */
  public newMessageTimestamp(): Timestamp {
    return Timestamp.fromMillis(serverClockService.nowSync());
  }

  public getChatId(firstUserId: string, secondUserId: string): string {
    return [firstUserId, secondUserId].sort().join('_');
  }

  private requireViewerId(): string {
    const viewerId = auth.currentUser?.uid;
    if (!viewerId) throw new Error('Authentication required');
    return viewerId;
  }

  // ── Conversation list (web chatFriendsServer) ──

  public async getChatFriendsPage(requestedLimit = CHAT_FRIEND_PAGE_SIZE, cursor: string | null = null): Promise<ChatFriendsPage> {
    const viewerId = this.requireViewerId();
    const { friendIds, nextCursor } = await this.getFriendshipPage(viewerId, requestedLimit, cursor);
    if (friendIds.length === 0) return { items: [], nextCursor };

    const [users, chats, accountSettings, summaries, pictures] = await Promise.all([
      Promise.all(friendIds.map((friendId) => getDoc(doc(db, 'users', friendId)).catch(() => null))),
      Promise.all(friendIds.map((friendId) => getDoc(doc(db, 'chats', this.getChatId(viewerId, friendId))).catch(() => null))),
      Promise.all(friendIds.map((friendId) => getDoc(doc(db, 'users', friendId, 'userSettings', 'account')).catch(() => null))),
      Promise.all(friendIds.map((friendId) => getDoc(doc(db, 'users', viewerId, 'conversationSummaries', friendId)).catch(() => null))),
      communityDataService.loadProfilePictures(friendIds).catch(() => new Map<string, string>()),
    ]);
    const fallbackSenderIds = await Promise.all(friendIds.map((friendId, index) => this.lastSenderFallback(viewerId, friendId, summaries[index], chats[index])));

    const items = friendIds.flatMap((friendId, index): ChatFriendRecord[] => {
      const userDocument = users[index];
      if (!userDocument?.exists()) return [];
      const user = userDocument.data();
      const activityStatus = accountSettings[index]?.data()?.activityStatus !== false;
      const lastActiveMs = readMillis(user.lastActive) ?? 0;
      const isOnline = activityStatus && lastActiveMs > 0 && Date.now() - lastActiveMs <= ONLINE_WINDOW_MS && readString(user.onlineStatus).toLowerCase() !== 'offline';
      const chat = chats[index]?.data() ?? {};
      const clearedAt = isRecord(chat.clearedAt) ? readSeconds(chat.clearedAt[viewerId]) : 0;
      const legacyMessages = (Array.isArray(chat.messages) ? chat.messages : []).filter(isRecord)
        .filter((message) => !clearedAt || readSeconds(message.timestamp) > clearedAt);
      const lastLegacyMessage = legacyMessages.at(-1) ?? {};
      const summary = summaries[index]?.data() ?? {};
      const mutedUntil = typeof summary.mutedUntil === 'number' ? summary.mutedUntil : null;
      const summaryTime = summary.lastMessageTime instanceof Timestamp ? summary.lastMessageTime : null;
      const legacyTime = lastLegacyMessage.timestamp instanceof Timestamp ? lastLegacyMessage.timestamp : null;
      return [{
        id: friendId,
        firstName: readString(user.firstName) || 'User',
        lastName: readString(user.lastName),
        userName: readString(user.userName) || 'user',
        profileImage: pictures.get(friendId) || this.profileImageFromUser(user),
        unreadCount: typeof summary.unreadCount === 'number'
          ? summary.unreadCount
          : legacyMessages.filter((message) => message.receiverId === viewerId && message.status === 'sent').length,
        lastMessage: typeof summary.lastMessagePreview === 'string' ? summary.lastMessagePreview : readString(lastLegacyMessage.message),
        lastMessageSenderId: readString(summary.lastMessageSenderId) || readString(lastLegacyMessage.senderId) || readString(chat.lastMessageSenderId) || fallbackSenderIds[index],
        lastMessageTime: summaryTime ?? legacyTime,
        isOnline,
        isPinned: summary.isPinned === true,
        isArchived: summary.isArchived === true,
        isMuted: mutedUntil !== null && mutedUntil > Date.now(),
        mutedUntil,
      }];
    });
    items.sort((first, second) => (second.lastMessageTime?.seconds ?? 0) - (first.lastMessageTime?.seconds ?? 0));
    // Only friends with messages get a summary back; a chat the member deleted stays deleted.
    void this.reconcileFriendConversationSummaries(viewerId, items.filter((item) => Boolean(item.lastMessage) || Boolean(item.lastMessageTime)).map((item) => item.id)).catch((error: unknown) => {
      console.error('[ChatDataService.reconcileFriendConversationSummaries] Error:', error instanceof Error ? error.message : 'Unknown error');
    });
    return { items, nextCursor };
  }

  private decodeFriendsCursor(value: string | null): FriendsCursor {
    if (!value) return { phase: 'userId1', afterId: null };
    try {
      const decoded: unknown = JSON.parse(value);
      if (isRecord(decoded) && (decoded.phase === 'userId1' || decoded.phase === 'userId2') && (decoded.afterId === null || typeof decoded.afterId === 'string')) {
        return { phase: decoded.phase, afterId: decoded.afterId };
      }
    } catch {
      // Invalid cursors are handled uniformly below.
    }
    throw new Error('Invalid cursor');
  }

  /** Accepted friendships where the viewer is userId1, then userId2, paged by document id. */
  private async getFriendshipPage(viewerId: string, requestedLimit: number, encodedCursor: string | null): Promise<{ friendIds: string[]; nextCursor: string | null }> {
    const pageSize = Number.isFinite(requestedLimit) ? Math.min(Math.max(Math.trunc(requestedLimit), 1), CHAT_FRIEND_PAGE_SIZE) : CHAT_FRIEND_PAGE_SIZE;
    const friendIds: string[] = [];
    let { phase, afterId } = this.decodeFriendsCursor(encodedCursor);
    for (let phaseIndex = 0; phaseIndex < 2 && friendIds.length < pageSize; phaseIndex += 1) {
      const remaining = pageSize - friendIds.length;
      const constraints: QueryConstraint[] = [where(phase, '==', viewerId), where('friendshipStatus', '==', 'accepted'), orderBy(documentId())];
      if (afterId) constraints.push(startAfter(afterId));
      const snapshot = await getDocs(query(collection(db, 'friendship'), ...constraints, limit(remaining + 1)));
      const pageDocuments = snapshot.docs.slice(0, remaining);
      pageDocuments.forEach((friendship) => {
        const friendId = readString(friendship.data()[phase === 'userId1' ? 'userId2' : 'userId1']);
        if (friendId && friendId !== viewerId && !friendIds.includes(friendId)) friendIds.push(friendId);
      });
      if (snapshot.docs.length > remaining) {
        const lastDocument = pageDocuments.at(-1);
        return { friendIds, nextCursor: lastDocument ? JSON.stringify({ phase, afterId: lastDocument.id }) : null };
      }
      if (phase === 'userId2') break;
      phase = 'userId2';
      afterId = null;
    }
    return { friendIds, nextCursor: null };
  }

  private async lastSenderFallback(viewerId: string, friendId: string, summary: DocumentSnapshot | null, chat: DocumentSnapshot | null): Promise<string | undefined> {
    const summaryData = summary?.data() ?? {};
    const chatData = chat?.data() ?? {};
    const known = readString(summaryData.lastMessageSenderId) || readString(chatData.lastMessageSenderId);
    if (known) return known;
    const hasPreview = typeof summaryData.lastMessagePreview === 'string' ? summaryData.lastMessagePreview.length > 0 : readString(chatData.lastMessage).length > 0;
    if (!hasPreview) return undefined;
    const latest = await getDocs(query(collection(db, 'chats', this.getChatId(viewerId, friendId), 'messages'), orderBy('timestamp', 'desc'), limit(1))).catch(() => null);
    return readString(latest?.docs[0]?.data().senderId) || undefined;
  }

  private profileImageFromUser(user: DocumentData): string | null {
    if (typeof user.profileImage === 'string' && user.profileImage) return user.profileImage;
    if (isRecord(user.profileImage) && typeof user.profileImage.imageURL === 'string') return user.profileImage.imageURL;
    return readString(user.profilePicture) || readString(user.avatar) || readString(user.photoURL) || null;
  }

  /** Web resolvedProfileImage: the postProfile selection first, then profile, then fields on the user document. */
  private async resolvedProfileImage(userId: string, user: DocumentData): Promise<string> {
    const selections = await getDocs(query(collection(db, 'profileImageSetAs'), where('userId', '==', userId))).catch(() => null);
    const selection = selections?.docs.find((item) => item.data().setAs === 'postProfile') ?? selections?.docs.find((item) => item.data().setAs === 'profile');
    const imageId = readString(selection?.data().profileImageId);
    if (imageId) {
      const image = await getDoc(doc(db, 'profileImages', imageId)).catch(() => null);
      const url = readString(image?.data()?.imageURL);
      if (url) return url;
    }
    return this.profileImageFromUser(user) ?? '';
  }

  private async reconcileFriendConversationSummaries(userId: string, peerIds: string[]): Promise<void> {
    const uniquePeerIds = [...new Set(peerIds.filter((peerId) => peerId && peerId !== userId))].slice(0, 50);
    if (uniquePeerIds.length === 0) return;
    const existing = await Promise.all(uniquePeerIds.map((peerId) => getDoc(doc(db, 'users', userId, 'conversationSummaries', peerId))));
    const missingIds = uniquePeerIds.filter((_peerId, index) => !existing[index].exists());
    if (missingIds.length === 0) return;
    const peers = await Promise.all(missingIds.map((peerId) => getDoc(doc(db, 'users', peerId))));
    const images = await Promise.all(peers.map((peer) => (peer.exists() ? this.resolvedProfileImage(peer.id, peer.data()) : Promise.resolve(''))));
    const activity = Timestamp.now();
    const batch = writeBatch(db);
    peers.forEach((peer, index) => {
      if (!peer.exists()) return;
      const data = peer.data();
      batch.set(doc(db, 'users', userId, 'conversationSummaries', peer.id), {
        chatId: this.getChatId(userId, peer.id),
        peerId: peer.id,
        peerFirstName: readString(data.firstName),
        peerLastName: readString(data.lastName),
        peerUserName: readString(data.userName),
        peerProfileImage: images[index],
        friendshipStatus: 'accepted',
        unreadCount: 0,
        lastActivityAt: activity,
        updatedAt: serverTimestamp(),
      }, { merge: true });
    });
    await batch.commit();
  }

  // ── Message pages (web GET /api/messaging) ──

  public async getMessagePage(peerId: string, requestedLimit = 30, cursor: string | null = null): Promise<ChatMessagePage> {
    const pageLimit = this.clampPageLimit(requestedLimit);
    const context = await this.loadMessageContext(peerId);
    const { clearedAtMillis, allLegacyMessages, messagesCollection } = context;

    if (cursor?.startsWith('legacy:')) {
      const legacyMessages = await this.legacyMessagesOutsideHead(context);
      const start = Number(cursor.slice(7));
      const items = legacyMessages.slice(start, start + pageLimit);
      const nextOffset = start + items.length;
      const hasMore = nextOffset < legacyMessages.length;
      return { items, nextCursor: hasMore ? `legacy:${nextOffset}` : null, hasMore, clearedAt: clearedAtMillis };
    }

    const constraints = this.orderedConstraints(context, 'desc');
    if (cursor) {
      const cursorDocument = await getDoc(doc(messagesCollection, cursor));
      if (cursorDocument.exists()) constraints.push(startAfter(cursorDocument));
    }
    const messageSnapshot = await getDocs(query(messagesCollection, ...constraints, limit(pageLimit + 1)));
    if (!messageSnapshot.empty) {
      const documents = messageSnapshot.docs.slice(0, pageLimit);
      const pageItems = documents.map((document) => ({ ...document.data(), id: document.id }));
      if (messageSnapshot.docs.length > pageLimit) {
        return { items: pageItems, nextCursor: documents.at(-1)?.id ?? null, hasMore: true, clearedAt: clearedAtMillis };
      }
      const messageIds = new Set(documents.map((document) => document.id));
      const legacyMessages = allLegacyMessages.filter((message) => typeof message.id !== 'string' || !messageIds.has(message.id));
      const legacyFill = legacyMessages.slice(0, Math.max(0, pageLimit - documents.length));
      const hasMore = legacyFill.length < legacyMessages.length;
      return { items: [...pageItems, ...legacyFill], nextCursor: hasMore ? `legacy:${legacyFill.length}` : null, hasMore, clearedAt: clearedAtMillis };
    }
    const items = allLegacyMessages.slice(0, pageLimit);
    const hasMore = items.length < allLegacyMessages.length;
    return { items, nextCursor: hasMore ? `legacy:${items.length}` : null, hasMore, clearedAt: clearedAtMillis };
  }

  /** Messages sent after the cursor message, oldest first (scrolling down from a jumped-to message). */
  public async getNewerPage(peerId: string, cursor: string, requestedLimit = 30): Promise<ChatMessagePage> {
    const pageLimit = this.clampPageLimit(requestedLimit);
    const context = await this.loadMessageContext(peerId);
    const { clearedAtMillis, messagesCollection } = context;

    if (cursor.startsWith('legacynewer:')) {
      const legacyMessages = await this.legacyMessagesOutsideHead(context);
      const end = Math.min(Math.max(Number(cursor.slice(12)) || 0, 0), legacyMessages.length);
      const start = Math.max(0, end - pageLimit);
      const items = legacyMessages.slice(start, end).reverse();
      // Once the old array runs out, continue with the oldest messages in the subcollection.
      return { items, nextCursor: start > 0 ? `legacynewer:${start}` : NEWER_HEAD_CURSOR, hasMore: true, clearedAt: clearedAtMillis };
    }

    const constraints = this.orderedConstraints(context, 'asc');
    if (cursor !== NEWER_HEAD_CURSOR) {
      const cursorDocument = await getDoc(doc(messagesCollection, cursor));
      if (!cursorDocument.exists()) return { items: [], nextCursor: null, hasMore: false, clearedAt: clearedAtMillis };
      constraints.push(startAfter(cursorDocument));
    }
    const messageSnapshot = await getDocs(query(messagesCollection, ...constraints, limit(pageLimit + 1)));
    const documents = messageSnapshot.docs.slice(0, pageLimit);
    const hasMore = messageSnapshot.docs.length > pageLimit;
    return {
      items: documents.map((document) => ({ ...document.data(), id: document.id })),
      nextCursor: hasMore ? documents.at(-1)?.id ?? null : null,
      hasMore,
      clearedAt: clearedAtMillis,
    };
  }

  /**
   * A small window of messages around one message, so a reply can jump to its original without loading the
   * whole history in between. Returns null when the message no longer exists (deleted or cleared).
   */
  public async getMessageWindow(peerId: string, target: MessageWindowTarget): Promise<ChatMessageWindow | null> {
    const context = await this.loadMessageContext(peerId);
    const { clearedAt, clearedAtMillis, messagesCollection } = context;

    let targetDocument: DocumentSnapshot | null = null;
    if (target.messageId && !target.messageId.startsWith('legacy:') && !target.messageId.includes('/')) {
      const byId = await getDoc(doc(messagesCollection, target.messageId));
      if (byId.exists()) targetDocument = byId;
    }
    if (!targetDocument && target.timestampSeconds) {
      const seconds = target.timestampSeconds;
      const sameSecond = await getDocs(query(
        messagesCollection,
        where('timestamp', '>=', new Timestamp(seconds, 0)),
        where('timestamp', '<', new Timestamp(seconds + 1, 0)),
        limit(10),
      ));
      targetDocument = sameSecond.docs.find((candidate) => candidate.data().senderId === target.senderId) ?? sameSecond.docs[0] ?? null;
    }

    if (targetDocument) {
      const targetTime: unknown = targetDocument.data()?.timestamp;
      if (clearedAt && targetTime instanceof Timestamp && targetTime.toMillis() <= clearedAt.toMillis()) return null;
      const [olderSnapshot, newerSnapshot] = await Promise.all([
        getDocs(query(messagesCollection, ...this.orderedConstraints(context, 'desc'), startAt(targetDocument), limit(MESSAGE_WINDOW_HALF + 2))),
        getDocs(query(messagesCollection, ...this.orderedConstraints(context, 'asc'), startAfter(targetDocument), limit(MESSAGE_WINDOW_HALF + 1))),
      ]);
      // Newest first, starting with the target itself.
      const olderDocuments = olderSnapshot.docs.slice(0, MESSAGE_WINDOW_HALF + 1);
      const newerDocuments = newerSnapshot.docs.slice(0, MESSAGE_WINDOW_HALF);
      const moreOlderInSubcollection = olderSnapshot.docs.length > MESSAGE_WINDOW_HALF + 1;
      // Unmigrated chats keep their oldest messages in the chat document's array.
      const hasLegacyOlder = !moreOlderInSubcollection && context.allLegacyMessages.length > 0;
      const hasNewer = newerSnapshot.docs.length > MESSAGE_WINDOW_HALF;
      const older = olderDocuments.map((document) => ({ ...document.data(), id: document.id })).reverse();
      return {
        items: [...older, ...newerDocuments.map((document) => ({ ...document.data(), id: document.id }))],
        targetIndex: older.length - 1,
        olderCursor: moreOlderInSubcollection ? olderDocuments.at(-1)?.id ?? null : hasLegacyOlder ? 'legacy:0' : null,
        hasOlder: moreOlderInSubcollection || hasLegacyOlder,
        newerCursor: hasNewer ? newerDocuments.at(-1)?.id ?? null : null,
        hasNewer,
        clearedAt: clearedAtMillis,
      };
    }

    const legacyMessages = await this.legacyMessagesOutsideHead(context);
    let index = target.messageId ? legacyMessages.findIndex((message) => message.id === target.messageId) : -1;
    if (index < 0 && target.timestampSeconds) {
      const sameSecond = (message: DocumentData) => readSeconds(message.timestamp) === target.timestampSeconds;
      index = legacyMessages.findIndex((message) => sameSecond(message) && message.senderId === target.senderId);
      if (index < 0) index = legacyMessages.findIndex(sameSecond);
    }
    if (index < 0) return null;
    const olderEnd = index + MESSAGE_WINDOW_HALF + 1;
    const newerStart = Math.max(0, index - MESSAGE_WINDOW_HALF);
    const older = legacyMessages.slice(index, olderEnd).reverse();
    return {
      items: [...older, ...legacyMessages.slice(newerStart, index).reverse()],
      targetIndex: older.length - 1,
      olderCursor: olderEnd < legacyMessages.length ? `legacy:${olderEnd}` : null,
      hasOlder: olderEnd < legacyMessages.length,
      newerCursor: newerStart > 0 ? `legacynewer:${newerStart}` : NEWER_HEAD_CURSOR,
      hasNewer: true,
      clearedAt: clearedAtMillis,
    };
  }

  private clampPageLimit(requestedLimit: number): number {
    return Number.isFinite(requestedLimit) ? Math.min(Math.max(Math.trunc(requestedLimit), 1), 50) : 30;
  }

  private async loadMessageContext(peerId: string): Promise<MessagePageContext> {
    const viewerId = this.requireViewerId();
    if (!peerId) throw new Error('peerId is required');
    const chatId = this.getChatId(viewerId, peerId);
    const chat = await getDoc(doc(db, 'chats', chatId));
    // chatId is built from the viewer's uid; a record made only by a typing ping has no participants yet.
    const chatParticipants = chat.exists() ? readStringList(chat.data().participants) : [];
    if (chatParticipants.length > 0 && !chatParticipants.includes(viewerId)) throw new Error('Conversation access denied');

    const chatData = chat.data() ?? {};
    const clearedAtValue = isRecord(chatData.clearedAt) ? chatData.clearedAt[viewerId] : null;
    const clearedAt = clearedAtValue instanceof Timestamp ? clearedAtValue : null;
    const migrationComplete = isRecord(chatData.legacyMessageMigration) && chatData.legacyMessageMigration.completed === true;
    const allLegacyMessages = !migrationComplete && Array.isArray(chatData.messages)
      ? chatData.messages.filter(isRecord)
        .filter((message) => !clearedAt || !(message.timestamp instanceof Timestamp) || message.timestamp.toMillis() > clearedAt.toMillis())
        .sort(compareNewestFirst)
      : [];
    return {
      clearedAt,
      clearedAtMillis: clearedAt?.toMillis() ?? null,
      allLegacyMessages,
      messagesCollection: collection(db, 'chats', chatId, 'messages'),
    };
  }

  /** Old-array messages that haven't been copied into the newest part of the messages subcollection. */
  private async legacyMessagesOutsideHead(context: MessagePageContext): Promise<DocumentData[]> {
    if (context.allLegacyMessages.length === 0) return [];
    const migratedHead = await getDocs(query(context.messagesCollection, orderBy('timestamp', 'desc'), limit(100)));
    const migratedIds = new Set(migratedHead.docs.map((document) => document.id));
    return context.allLegacyMessages.filter((message) => typeof message.id !== 'string' || !migratedIds.has(message.id));
  }

  private orderedConstraints(context: MessagePageContext, direction: 'asc' | 'desc'): QueryConstraint[] {
    return context.clearedAt
      ? [where('timestamp', '>', context.clearedAt), orderBy('timestamp', direction)]
      : [orderBy('timestamp', direction)];
  }

  // ── Sending (web POST /api/messaging) ──

  public async sendMessage(payload: OutgoingMessage): Promise<DocumentData> {
    const senderId = this.requireViewerId();
    const receiverId = payload.receiverId.trim();
    const text = payload.message.trim();
    if (!receiverId || (!text && !payload.attachment && !payload.stickerData && !payload.voiceNoteData)) throw new Error('Message content is required');

    const { sender, receiver, senderPrivate } = await this.sendProfiles(senderId, receiverId);
    const restriction = this.messagingRestriction(sender ? { ...sender, ...senderPrivate } : undefined);
    if (restriction) throw new Error(restriction);
    if (!receiver) throw new Error('Recipient not found');
    if (readStringList(sender?.blockList).includes(receiverId) || readStringList(receiver.blockList).includes(senderId)) {
      throw new Error('Message cannot be sent due to active block restrictions');
    }

    const chatId = this.getChatId(senderId, receiverId);
    const sendKey = JSON.stringify([senderId, receiverId, text, payload.attachment ?? null, payload.stickerData ?? null, payload.voiceNoteData ?? null]);
    const messageId = payload.messageId ?? this.pendingSendIds.get(sendKey) ?? createMessageId();
    if (!payload.messageId) this.pendingSendIds.set(sendKey, messageId);
    const timestamp = Timestamp.fromMillis(payload.timestampMillis ?? serverClockService.nowSync());
    const preview = this.previewFor(payload, text);
    const messageRecord: DocumentData = {
      id: messageId,
      senderId,
      receiverId,
      message: text,
      status: 'sent',
      timestamp,
      ...(payload.replyTo ? { replyTo: payload.replyTo } : {}),
      ...(payload.attachment ? { attachment: payload.attachment } : {}),
      ...(payload.stickerData ? { ...payload.stickerData, type: 'sticker' } : {}),
      ...(payload.voiceNoteData ? { ...payload.voiceNoteData, type: 'voiceNote' } : {}),
      ...(payload.isForwarded ? { isForwarded: true } : {}),
      ...(payload.albumId ? { albumId: payload.albumId } : {}),
      ...(payload.location ? { location: payload.location } : {}),
      ...(payload.contact ? { contact: payload.contact } : {}),
    };
    const messageRef = doc(db, 'chats', chatId, 'messages', messageId);
    // The phone's native SDK confirms a save much sooner than the web SDK's long polling; use it when it is signed in.
    let savedNatively = false;
    try {
      savedNatively = await nativeChatWriteService.commitMessage({ senderId, receiverId, chatId, messageId, message: messageRecord, lastMessage: preview.preview, lastMessageTime: timestamp });
    } catch (error: unknown) {
      // Saved below through the web SDK instead; if the native save did go through, that save finds it and counts it.
      console.warn('[ChatDataService.sendMessage] Error: native save failed, using the web SDK:', error instanceof Error ? error.message : String(error));
    }
    if (savedNatively) {
      this.pendingSendIds.delete(sendKey);
      this.afterMessageSaved(chatId, messageId, senderId, sender ?? {}, receiverId, receiver, preview, timestamp);
      return messageRecord;
    }
    // One write, no read first: the rules let a message be created once only (the sender can't overwrite it), so a
    // repeated send of the same id fails as a whole and the unread count below is never counted twice.
    const batch = writeBatch(db);
    batch.set(messageRef, messageRecord);
    // 7.4: unread counts are per person (the old single unreadCount was shared by both people).
    batch.set(doc(db, 'chats', chatId), { participants: [senderId, receiverId], lastMessageTime: timestamp, lastMessage: preview.preview, lastMessageSenderId: senderId, unreadCounts: { [receiverId]: increment(1) }, updatedAt: serverTimestamp() }, { merge: true });
    try {
      await batch.commit();
    } catch (error: unknown) {
      // Already saved by an earlier try (its reply was lost): that counts as sent.
      const existing = await getDoc(messageRef).catch(() => null);
      if (existing?.exists()) {
        this.pendingSendIds.delete(sendKey);
        const savedAt: unknown = existing.data().timestamp;
        if (savedAt instanceof Timestamp && !(await this.isInChatList(senderId, receiverId, savedAt))) {
          this.afterMessageSaved(chatId, messageId, senderId, sender ?? {}, receiverId, receiver, preview, savedAt);
        }
        return { ...existing.data(), id: messageId };
      }
      // A refused send may be a block or a restriction made since the profiles were read: read them again next time.
      this.sendProfileCache.delete(receiverId);
      throw error;
    }
    this.pendingSendIds.delete(sendKey);
    this.afterMessageSaved(chatId, messageId, senderId, sender ?? {}, receiverId, receiver, preview, timestamp);
    return messageRecord;
  }

  /** Whether the sender's own chat list already shows a message sent at this time, or a later one. */
  private async isInChatList(senderId: string, receiverId: string, sentAt: Timestamp): Promise<boolean> {
    const summary = await getDoc(doc(db, 'users', senderId, 'conversationSummaries', receiverId)).catch(() => null);
    const lastMessageTime: unknown = summary?.data()?.lastMessageTime;
    return lastMessageTime instanceof Timestamp && lastMessageTime.toMillis() >= sentAt.toMillis();
  }

  /** Once a message is saved the sender sees the tick at once; both chat lists and the push follow without holding it up. */
  private afterMessageSaved(chatId: string, messageId: string, senderId: string, sender: DocumentData, receiverId: string, receiver: DocumentData, preview: { preview: string; type: MessageType }, timestamp: Timestamp): void {
    const listsUpdated = this.updateConversationSummaries(chatId, senderId, sender, receiverId, receiver, preview.preview, preview.type, timestamp)
      .catch((error: unknown) => console.error('[ChatDataService.afterMessageSaved] Error: conversation summaries not updated', error));
    // The receiver's device notification is sent by the app's server; a failed push never fails the send. It follows the
    // chat lists, because the server also corrects the time they show when this phone's clock is behind.
    if (preview.type !== 'system') {
      void listsUpdated
        .then(() => appServerService.call('sendMessagePush', { receiverId, messageId, message: preview.preview || 'Sent you a message' }))
        .catch(() => undefined);
    }
  }

  private previewFor(payload: OutgoingMessage, text: string): { preview: string; type: MessageType } {
    if (payload.voiceNoteData) return { preview: 'Voice note', type: 'voiceNote' };
    if (payload.stickerData) return { preview: 'Sticker', type: 'sticker' };
    if (payload.attachment) return { preview: payload.attachment.fileName || 'Attachment', type: 'attachment' };
    if (payload.location) return { preview: locationSummary(payload.location), type: 'text' };
    if (payload.contact) return { preview: contactSummary(payload.contact), type: 'text' };
    const sharedContent = sharedContentMessageService.parse(text);
    if (sharedContent) return { preview: sharedContent.summary, type: 'text' };
    return { preview: text, type: text.startsWith('[SYS:') ? 'system' : 'text' };
  }

  /**
   * Both profiles a send checks (restrictions, blocks, names for the chat lists). Kept for a short while per
   * conversation, so the next messages in a row skip this read; the database rules still refuse a blocked or banned
   * sender on every write.
   */
  private async sendProfiles(senderId: string, receiverId: string): Promise<SendProfiles> {
    const cached = this.sendProfileCache.get(receiverId);
    if (cached && cached.senderId === senderId && Date.now() - cached.readAt < SEND_PROFILE_CACHE_MS) return cached.profiles;
    let reads: Awaited<ReturnType<typeof this.readSendProfiles>>;
    try {
      reads = await this.readSendProfiles(senderId, receiverId);
    } catch (error: unknown) {
      // Offline: an older copy of the same conversation's profiles still lets the message queue and send on
      // reconnect (the database rules check blocks and restrictions again on the write itself).
      if (cached && cached.senderId === senderId) return cached.profiles;
      throw error;
    }
    const [sender, receiver, senderPrivate] = reads;
    const profiles: SendProfiles = { sender: sender.data(), receiver: receiver.data(), senderPrivate: senderPrivate?.data() };
    this.sendProfileCache.set(receiverId, { senderId, readAt: Date.now(), profiles });
    return profiles;
  }

  private readSendProfiles(senderId: string, receiverId: string) {
    return Promise.all([
      getDoc(doc(db, 'users', senderId)),
      getDoc(doc(db, 'users', receiverId)),
      // Restriction reasons and accountRestrictions live in the sender's private profile.
      getDoc(privateProfileService.reference(senderId)).catch(() => null),
    ]);
  }

  /** Web getModerationRestriction(userId, 'messaging'). */
  private messagingRestriction(user: DocumentData | undefined): string | null {
    if (!user) return null;
    const now = Date.now();
    if (user.accountStatus === 'banned' || user.isBanned === true) return readString(user.statusReason) || 'This account has been banned.';
    if (user.accountStatus === 'suspended' || user.isSuspended === true) {
      const suspendedUntil = readMillis(user.suspendedUntil);
      if (!suspendedUntil || suspendedUntil > now) return readString(user.statusReason) || 'This account is currently suspended.';
    }
    const restrictions = isRecord(user.accountRestrictions) ? user.accountRestrictions : {};
    const restrictionExpiry = readMillis(restrictions.expiresAt);
    if (restrictions.messaging === true && (!restrictionExpiry || restrictionExpiry > now)) return readString(restrictions.reason) || 'This account cannot use messaging right now.';
    if (user.isMessagingDisabled === true) {
      const messagingExpiry = readMillis(user.messagingDisabledUntil);
      if (!messagingExpiry || messagingExpiry > now) return readString(user.messagingDisabledReason) || 'Private messaging is temporarily disabled for this account.';
    }
    return null;
  }

  private async updateConversationSummaries(chatId: string, senderId: string, sender: DocumentData, receiverId: string, receiver: DocumentData, preview: string, messageType: MessageType, timestamp: Timestamp): Promise<void> {
    const [senderImage, receiverImage] = await Promise.all([this.resolvedProfileImage(senderId, sender), this.resolvedProfileImage(receiverId, receiver)]);
    const common = {
      chatId,
      lastMessagePreview: preview.slice(0, 240),
      lastMessageSenderId: senderId,
      lastMessageType: messageType,
      lastMessageTime: timestamp,
      lastActivityAt: timestamp,
      friendshipStatus: 'accepted',
      updatedAt: serverTimestamp(),
    };
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', senderId, 'conversationSummaries', receiverId), {
      ...common, peerId: receiverId, peerFirstName: readString(receiver.firstName), peerLastName: readString(receiver.lastName), peerUserName: readString(receiver.userName), peerProfileImage: receiverImage, unreadCount: 0,
    }, { merge: true });
    batch.set(doc(db, 'users', receiverId, 'conversationSummaries', senderId), {
      ...common, peerId: senderId, peerFirstName: readString(sender.firstName), peerLastName: readString(sender.lastName), peerUserName: readString(sender.userName), peerProfileImage: senderImage, unreadCount: increment(1),
    }, { merge: true });
    await batch.commit();
  }

  // ── Conversation state (web PATCH /api/messaging) ──

  public async updateConversation(peerId: string, action: ConversationAction = 'read', mutedUntil?: number | null): Promise<void> {
    const viewerId = this.requireViewerId();
    if (!peerId) throw new Error('peerId is required');
    const summaryRef = doc(db, 'users', viewerId, 'conversationSummaries', peerId);
    const setSummary = (fields: DocumentData) => writeBatch(db).set(summaryRef, { ...fields, updatedAt: serverTimestamp() }, { merge: true }).commit();
    if (action === 'unread') return setSummary({ unreadCount: 1 });
    if (action === 'archive' || action === 'unarchive') return setSummary({ isArchived: action === 'archive' });
    if (action === 'pin' || action === 'unpin') return setSummary({ isPinned: action === 'pin' });
    if (action === 'mute') return setSummary({ mutedUntil: typeof mutedUntil === 'number' ? mutedUntil : Number.MAX_SAFE_INTEGER });
    if (action === 'unmute') return setSummary({ mutedUntil: null });

    const chatRef = doc(db, 'chats', this.getChatId(viewerId, peerId));
    await this.markReceivedMessagesRead(chatRef, viewerId);
    const chat = await getDoc(chatRef);
    const batch = writeBatch(db);
    if (chat.exists()) batch.set(chatRef, { unreadCount: 0, unreadCounts: { [viewerId]: 0 }, updatedAt: serverTimestamp() }, { merge: true });
    batch.set(summaryRef, { unreadCount: 0, updatedAt: serverTimestamp() }, { merge: true });
    await batch.commit();
    const legacyMessages = chat.exists() && Array.isArray(chat.data().messages) ? chat.data().messages.filter(isRecord) as Record<string, unknown>[] : [];
    if (legacyMessages.some((message) => message.receiverId === viewerId && message.status !== 'read')) {
      await updateDoc(chatRef, { messages: legacyMessages.map((message) => (message.receiverId === viewerId ? { ...message, status: 'read' } : message)) })
        .catch((error: unknown) => console.warn('[ChatDataService.updateConversation] Error:', error instanceof Error ? error.message : 'legacy read state not saved'));
    }
  }

  /** Marks all of the viewer's unread received messages as read, in batches, until none are left. */
  private async markReceivedMessagesRead(chatRef: DocumentReference, viewerId: string): Promise<void> {
    const messages = collection(chatRef, 'messages');
    for (let round = 0; round < READ_MAX_BATCHES; round += 1) {
      // Equality-only filters, so no composite index is needed.
      const unread = await getDocs(query(messages, where('receiverId', '==', viewerId), where('status', 'in', ['sent', 'delivered']), limit(READ_BATCH_SIZE)));
      if (unread.empty) return;
      const batch = writeBatch(db);
      unread.docs.forEach((message) => batch.update(message.ref, { status: 'read', readAt: serverTimestamp() }));
      await batch.commit();
      if (unread.size < READ_BATCH_SIZE) return;
    }
  }

  /**
   * Deletes a chat for the signed-in member only, up to `seenUntil`: the newest message they had on screen. A newer one
   * stays visible and keeps its place in the chat list. Without `seenUntil`, everything saved so far is hidden.
   * `seenIds` are the messages on screen (none from the chat list), so one that arrives late with an older time stays too.
   */
  public async clearConversation(chatId: string, seenUntil: Timestamp | null = null, seenIds: readonly string[] = []): Promise<ChatClearResult> {
    for (let attempt = 1; ; attempt += 1) {
      const result = await this.clearUnchangedConversation(chatId, seenUntil, new Set(seenIds));
      if (result) return result;
      if (attempt >= CLEAR_MAX_ATTEMPTS) throw new Error('The chat keeps changing. Please try again.');
    }
  }

  /** One try of the delete. Null when a message was saved between reading the messages and saving the delete. */
  private async clearUnchangedConversation(chatId: string, seenUntil: Timestamp | null, seenIds: ReadonlySet<string>): Promise<ChatClearResult | null> {
    const viewerId = this.requireViewerId();
    const chatRef = doc(db, 'chats', chatId);
    // From the server only: without a connection the usual reads return the phone's copy, which can miss the newest messages.
    const chat = await getDocFromServer(chatRef);
    if (!chat.exists()) {
      // A friend's row before the first message: only the row goes.
      const rowPeerId = chatId.split('_').find((participant) => participant !== viewerId);
      if (rowPeerId) await deleteDoc(doc(db, 'users', viewerId, 'conversationSummaries', rowPeerId));
      return { clearedAt: null, hasNewerMessage: false };
    }
    const { participants: savedParticipants, messages: savedMessages, lastMessageTime, lastMessage, lastMessageSenderId, updatedAt, clearedAt: savedClearTimes } = chat.data();
    const participants = readStringList(savedParticipants);
    if (!participants.includes(viewerId)) throw new Error('Conversation access denied');
    const peerId = participants.find((participant) => participant !== viewerId);

    const until = seenUntil && !hasSeenWholeChat(seenUntil, lastMessageTime) ? seenUntil : null;
    // An earlier delete already hides everything up to its time; a new one never brings messages back.
    const deletedBefore: unknown = isRecord(savedClearTimes) ? savedClearTimes[viewerId] : null;
    const [existingMessages, hasLaterMessage] = await Promise.all([
      getDocsFromServer(query(collection(chatRef, 'messages'), ...(until ? [where('timestamp', '<=', until)] : []), orderBy('timestamp', 'desc'), limit(CLEAR_MARK_LIMIT))),
      until ? this.hasVisibleMessageAfter(chatRef, laterTime(until, deletedBefore), viewerId) : false,
    ]);
    const legacyMessages: unknown[] = Array.isArray(savedMessages) ? savedMessages : [];
    const newestMessageTime = until ?? newestTime([...existingMessages.docs.map((message) => message.data()), ...legacyMessages.filter(isRecord)]
      .map((message) => message.timestamp)
      .filter((time): time is Timestamp => time instanceof Timestamp));
    // The message saved last can carry an older time than what the member saw: a photo that took long to upload, or a
    // clock that is behind. If it wasn't on screen it stays, and the delete stops just before it.
    const lateTime = until && lastMessageTime instanceof Timestamp && lastMessageTime.toMillis() < until.toMillis() ? lastMessageTime.toMillis() : null;
    const lateIds = new Set(lateTime === null ? [] : existingMessages.docs.filter((message) => {
      const { senderId, timestamp, deletedFor } = message.data();
      return senderId !== viewerId && timestamp instanceof Timestamp && timestamp.toMillis() === lateTime && !seenIds.has(message.id) && !readStringList(deletedFor).includes(viewerId);
    }).map((message) => message.id));
    const hasNewerMessage = hasLaterMessage || lateIds.size > 0;
    const deletedUntil = lateTime !== null && lateIds.size > 0 ? Timestamp.fromMillis(lateTime - 1) : chatClearTime(newestMessageTime, serverClockService.nowSync());
    const clearedAt = deletedUntil && laterTime(deletedUntil, deletedBefore);

    const isSaved = await runTransaction(db, async (transaction) => {
      const summaryRef = peerId ? doc(db, 'users', viewerId, 'conversationSummaries', peerId) : null;
      const [currentChat, summary] = await Promise.all([transaction.get(chatRef), summaryRef && hasNewerMessage ? transaction.get(summaryRef) : null]);
      // Every send also writes the chat, so an unchanged chat means the reads above missed nothing.
      if (!isSameTime(currentChat.data()?.updatedAt, updatedAt) || !isSameTime(currentChat.data()?.lastMessageTime, lastMessageTime)) return false;
      // Legacy messages kept in the chat doc are hidden by clearedAt; rewriting that array is refused by the rules and would fail the whole clear.
      if (clearedAt) transaction.set(chatRef, { clearedAt: { [viewerId]: clearedAt }, updatedAt: serverTimestamp() }, { merge: true });
      if (summaryRef && !hasNewerMessage) transaction.delete(summaryRef);
      // The row stays for a newer message, and shows that message, so the next delete from the list includes it.
      const shownTime: unknown = summary?.data()?.lastMessageTime;
      if (summaryRef && lastMessageTime instanceof Timestamp && shownTime instanceof Timestamp && shownTime.toMillis() < lastMessageTime.toMillis()) {
        transaction.set(summaryRef, {
          lastMessageTime,
          lastActivityAt: lastMessageTime,
          ...(typeof lastMessage === 'string' ? { lastMessagePreview: lastMessage.slice(0, 240) } : {}),
          ...(typeof lastMessageSenderId === 'string' ? { lastMessageSenderId } : {}),
          updatedAt: serverTimestamp(),
        }, { merge: true });
      }
      existingMessages.docs.forEach((message) => {
        if (!lateIds.has(message.id) && !readStringList(message.data().deletedFor).includes(viewerId)) transaction.update(message.ref, { deletedFor: arrayUnion(viewerId) });
      });
      return true;
    });
    return isSaved ? { clearedAt: clearedAt?.toMillis() ?? null, hasNewerMessage } : null;
  }

  /** Whether a message after this time is still visible to the member; one they deleted before doesn't count. */
  private async hasVisibleMessageAfter(chatRef: DocumentReference, time: Timestamp, viewerId: string): Promise<boolean> {
    const newer = query(collection(chatRef, 'messages'), where('timestamp', '>', time), orderBy('timestamp', 'asc'), limit(CLEAR_NEWER_PAGE_SIZE));
    let page = await getDocsFromServer(newer);
    for (;;) {
      if (page.docs.some((message) => !readStringList(message.data().deletedFor).includes(viewerId))) return true;
      if (page.size < CLEAR_NEWER_PAGE_SIZE) return false;
      page = await getDocsFromServer(query(newer, startAfter(page.docs[page.size - 1])));
    }
  }

  // ── Message actions (web POST /api/messaging/actions) ──

  public async applyMessageAction(payload: MessageAction): Promise<DocumentData | null> {
    const viewerId = this.requireViewerId();
    const chatRef = doc(db, 'chats', payload.chatId);
    const chat = await getDoc(chatRef);
    if (!chat.exists()) throw new Error('Conversation not found');
    const participants = readStringList(chat.data().participants);
    if (!participants.includes(viewerId)) throw new Error('Conversation access denied');
    const peerId = participants.find((participant) => participant !== viewerId);

    const matches = (message: Record<string, unknown>): boolean => {
      if (payload.messageId && message.id === payload.messageId) return true;
      return Boolean(payload.timestampSeconds) && readSeconds(message.timestamp) === payload.timestampSeconds;
    };
    const legacyMessages = Array.isArray(chat.data().messages) ? chat.data().messages.filter(isRecord) as Record<string, unknown>[] : [];
    let messageDocument: DocumentSnapshot | null = payload.messageId ? await getDoc(doc(chatRef, 'messages', payload.messageId)) : null;
    const legacyTarget = legacyMessages.find(matches);
    // Messages saved in the messages subcollection can't be matched by the old array; find them by their send time.
    if (!messageDocument?.exists() && !legacyTarget && payload.timestampSeconds) {
      const seconds = payload.timestampSeconds;
      const sameSecond = await getDocs(query(
        collection(chatRef, 'messages'),
        where('timestamp', '>=', new Timestamp(seconds, 0)),
        where('timestamp', '<', new Timestamp(seconds + 1, 0)),
        limit(10),
      ));
      messageDocument = sameSecond.docs.find((candidate) => candidate.data().senderId === viewerId) ?? sameSecond.docs[0] ?? null;
    }
    const target: Record<string, unknown> | undefined = messageDocument?.exists() ? { id: messageDocument.id, ...messageDocument.data() } : legacyTarget;
    if (!target) throw new Error('Message not found');
    if ((payload.action === 'delete' && payload.deleteForEveryone) || payload.action === 'edit') {
      if (target.senderId !== viewerId) throw new Error('Only the sender can modify this message');
    }

    let nextTarget: Record<string, unknown>;
    if (payload.action === 'react') {
      const emoji = payload.emoji.trim();
      if (!emoji) throw new Error('Reaction is required');
      nextTarget = { ...target, reactions: applyReaction(isRecord(target.reactions) ? target.reactions as ReactionMap : {}, viewerId, emoji) };
    } else if (payload.action === 'edit') {
      const createdAt = target.timestamp instanceof Timestamp ? target.timestamp.toMillis() : 0;
      if (!createdAt || serverClockService.nowSync() - createdAt > EDIT_WINDOW_MS || target.isDeletedForEveryone === true || isRecord(target.location) || isRecord(target.contact)) throw new Error('This message can no longer be edited');
      const message = payload.message.trim();
      if (!message) throw new Error('Message is required');
      nextTarget = { ...target, message, isEdited: true, editedAt: Timestamp.now() };
    } else if (payload.deleteForEveryone) {
      nextTarget = { ...target, message: DELETED_MESSAGE_TEXT, isDeletedForEveryone: true, type: 'text' };
      DELETED_CONTENT_FIELDS.forEach((key) => delete nextTarget[key]);
    } else {
      nextTarget = { ...target, deletedFor: [...new Set([...readStringList(target.deletedFor), viewerId])] };
    }

    const batch = writeBatch(db);
    // The old array is closed to apps. A copy there of a message that has its own document is left to the server.
    batch.update(chatRef, legacyTarget && !messageDocument?.exists()
      ? { messages: legacyMessages.map((message) => (message === legacyTarget ? nextTarget : message)), updatedAt: serverTimestamp() }
      : { updatedAt: serverTimestamp() });
    const messageId = readString(target.id) || payload.messageId;
    const isRemoved = payload.action === 'delete' && payload.deleteForEveryone;
    // A merge adds to the reactions and never takes one away, so they are replaced as a whole.
    if (messageId && messageDocument?.exists() && payload.action === 'react') batch.update(messageDocument.ref, { reactions: nextTarget.reactions });
    // A merge keeps fields that are left out, so deleted content is removed by name. The server deletes the file and the other copies.
    else if (messageId) {
      batch.set(doc(chatRef, 'messages', messageId), {
        ...nextTarget,
        ...(isRemoved ? Object.fromEntries(DELETED_CONTENT_FIELDS.filter((key) => key in target).map((key) => [key, deleteField()])) : {}),
      }, { merge: true });
    }
    const lastMessageTime = chat.data().lastMessageTime;
    const isLatest = lastMessageTime instanceof Timestamp && lastMessageTime.seconds === readSeconds(target.timestamp);
    if (isLatest && payload.action !== 'react' && peerId) {
      const preview = readString(nextTarget.message).slice(0, 240);
      const ownSummary = doc(db, 'users', viewerId, 'conversationSummaries', peerId);
      if (payload.action === 'delete' && !payload.deleteForEveryone) {
        batch.set(ownSummary, { lastMessagePreview: '', updatedAt: serverTimestamp() }, { merge: true });
      } else {
        batch.set(ownSummary, { lastMessagePreview: preview, updatedAt: serverTimestamp() }, { merge: true });
        batch.set(doc(db, 'users', peerId, 'conversationSummaries', viewerId), { lastMessagePreview: preview, updatedAt: serverTimestamp() }, { merge: true });
        batch.set(chatRef, { lastMessage: preview }, { merge: true });
      }
    }
    await batch.commit();
    return nextTarget;
  }
}

export const chatDataService = ChatDataService.getInstance();
