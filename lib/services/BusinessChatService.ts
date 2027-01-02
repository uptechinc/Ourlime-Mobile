import { collection, doc, limit, onSnapshot, orderBy, query, Timestamp, where, type FirestoreError } from 'firebase/firestore';
import { db } from '@/lib/firebaseConfig';
import { businessChatId, readBusinessChat, readBusinessMessage, type BusinessChat, type BusinessMessageFields, type BusinessProduct } from '@/lib/messaging/businessChats';
import { messagingService, type Attachment, type FullMessage, type OutgoingContent } from '@/lib/messaging/MessagingService';
import { marketApiClient } from './MarketApiClient';

/** Chats in the list, as many as on the website. */
const CHAT_LIST_LIMIT = 50;
/** A chat opened from "Message seller" can't be listened to until its first message is saved. */
const LISTEN_AGAIN_MS = 3_000;

type SavedMessage = Omit<BusinessMessageFields, 'deletedFor'>;
export type BusinessChatUpdate = { chat: BusinessChat | null; messages: FullMessage[]; hasOlder: boolean };

const toFullMessage = (message: BusinessMessageFields): FullMessage => ({ ...message, timestamp: new Timestamp(message.timestamp.seconds, message.timestamp.nanoseconds) });

/**
 * Chats between buyers and sellers about a listing (tempChats), shared with the website's Business chats. Members read
 * them from Firestore; sending, reading and deleting go through the website's /api/temp-messaging routes, served by the
 * marketApi function.
 */
export class BusinessChatService {
  private static instance: BusinessChatService;
  private openPeerId = '';

  private constructor() {}

  public static getInstance(): BusinessChatService {
    if (!BusinessChatService.instance) BusinessChatService.instance = new BusinessChatService();
    return BusinessChatService.instance;
  }

  /** The chat on screen ('' when none), so its own messages are not announced as well. */
  public setOpenPeer(peerId: string): void {
    this.openPeerId = peerId;
  }

  public isOpen(peerId: string): boolean {
    return peerId !== '' && this.openPeerId === peerId;
  }

  public subscribeToChats(userId: string, onChats: (chats: BusinessChat[]) => void, onError: (error: FirestoreError) => void): () => void {
    const chats = query(collection(db, 'tempChats'), where('participants', 'array-contains', userId), orderBy('lastMessageTime', 'desc'), limit(CHAT_LIST_LIMIT));
    return onSnapshot(chats, (snapshot) => onChats(snapshot.docs.flatMap((chat) => readBusinessChat(chat.id, chat.data(), userId) ?? [])), onError);
  }

  /** One chat and its newest messages, live. A chat that does not exist yet is an empty one. */
  public subscribeToChat(chatId: string, userId: string, messageLimit: number, onUpdate: (update: BusinessChatUpdate) => void, onError: (error: FirestoreError) => void): () => void {
    const chatReference = doc(db, 'tempChats', chatId);
    const messagesQuery = query(collection(chatReference, 'messages'), orderBy('timestamp', 'desc'), limit(messageLimit));
    let chat: BusinessChat | null = null;
    let messages: BusinessMessageFields[] | null = null;
    let hasChat = false;
    let hasOlder = false;
    let isActive = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let unsubscribes: (() => void)[] = [];

    const stop = (): void => {
      unsubscribes.forEach((unsubscribe) => unsubscribe());
      unsubscribes = [];
    };
    // Both are needed: the chat says which messages this member deleted.
    const publish = (): void => {
      if (!isActive || !hasChat || !messages) return;
      const savedIds = new Set(messages.map((message) => message.id));
      const legacy = hasOlder ? [] : (chat?.legacyMessages ?? []).filter((message) => !savedIds.has(message.id));
      onUpdate({ chat, messages: [...legacy, ...messages].map(toFullMessage), hasOlder });
    };
    const handleError = (error: FirestoreError): void => {
      if (!isActive) return;
      stop();
      if (error.code !== 'permission-denied') {
        console.error('[BusinessChatService.subscribeToChat] Error:', error.message);
        onError(error);
        return;
      }
      if (!hasChat) onUpdate({ chat: null, messages: [], hasOlder: false });
      clearTimeout(retryTimer);
      retryTimer = setTimeout(listen, LISTEN_AGAIN_MS);
    };
    const listen = (): void => {
      if (!isActive) return;
      unsubscribes = [
        onSnapshot(chatReference, (snapshot) => {
          chat = readBusinessChat(chatId, snapshot.data(), userId);
          hasChat = true;
          publish();
        }, handleError),
        onSnapshot(messagesQuery, (snapshot) => {
          messages = snapshot.docs.flatMap((message) => readBusinessMessage(message.id, message.data()) ?? []);
          hasOlder = snapshot.size >= messageLimit;
          publish();
        }, handleError),
      ];
    };
    listen();
    return () => {
      isActive = false;
      clearTimeout(retryTimer);
      stop();
    };
  }

  /** Saves a message under the id it already has on screen, so trying again can't send it twice. */
  public async send(pending: FullMessage & { id: string }, content: OutgoingContent, product: BusinessProduct): Promise<FullMessage> {
    const attachment = this.attachmentOf(content);
    const saved = await marketApiClient.request<SavedMessage>('POST', '/api/temp-messaging', {
      body: {
        id: pending.id,
        chatId: businessChatId(pending.senderId, pending.receiverId),
        receiverId: pending.receiverId,
        message: content.text.trim(),
        productContext: product,
        ...(attachment ? { attachment } : {}),
      },
    });
    const message = readBusinessMessage(pending.id, saved);
    return message ? toFullMessage(message) : { ...pending, localState: undefined };
  }

  public createPending(peerId: string, userId: string, content: OutgoingContent): FullMessage & { id: string } {
    const attachment = this.attachmentOf(content);
    return messagingService.createPendingMessage(peerId, userId, { text: content.text, ...(attachment ? { attachment } : {}) });
  }

  public async markRead(chatId: string): Promise<void> {
    await marketApiClient.request<undefined>('PATCH', `/api/temp-messaging/${encodeURIComponent(chatId)}`, { body: { action: 'read' } });
  }

  /** Deletes the chat for this member only, up to the newest message on screen. Newer ones stay. */
  public async clear(chatId: string, messages: FullMessage[]): Promise<void> {
    const saved = messages.filter((message) => !message.localState);
    const newest = saved.at(-1)?.timestamp;
    await marketApiClient.request<undefined>('PATCH', `/api/temp-messaging/${encodeURIComponent(chatId)}`, {
      body: {
        action: 'clear',
        ...(newest ? { seenUntil: { seconds: newest.seconds, nanoseconds: newest.nanoseconds }, seenIds: saved.flatMap((message) => message.id ?? []) } : {}),
      },
    });
  }

  /** These chats keep stickers, GIFs and voice notes as files, which is what the website shows there. */
  private attachmentOf(content: OutgoingContent): Attachment | undefined {
    if (content.attachment) return content.attachment;
    if (content.stickerData) {
      const isGif = content.stickerData.packId === 'giphy';
      return { url: content.stickerData.stickerUrl, fileName: isGif ? 'GIF' : 'Sticker', fileType: isGif ? 'image/gif' : 'image/png', fileSize: 0 };
    }
    if (content.voiceNoteData) return { url: content.voiceNoteData.audioUrl, fileName: 'Voice note.m4a', fileType: 'audio/mp4', fileSize: 0 };
    return undefined;
  }
}

export const businessChatService = BusinessChatService.getInstance();
