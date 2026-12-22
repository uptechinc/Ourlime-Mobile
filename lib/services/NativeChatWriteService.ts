import { Platform } from 'react-native';
import { Timestamp as WebTimestamp, type DocumentData } from 'firebase/firestore';
import { nativeSessionService } from './NativeSessionService';

type NativeFirestoreModule = typeof import('@react-native-firebase/firestore');

/** One chat message and the chat's summary fields, saved together. */
export type NativeChatMessageWrite = {
  senderId: string;
  receiverId: string;
  chatId: string;
  messageId: string;
  /** The message as the web SDK would store it (its Timestamps are converted here). */
  message: DocumentData;
  lastMessage: string;
  lastMessageTime: WebTimestamp;
};

/**
 * Saves a chat message through the phone's native Firestore SDK when its session is ready. The native SDK keeps a
 * streaming connection to the database, so the save is confirmed much sooner than through the web SDK, which this
 * app runs in long-polling mode. Returns false without writing when the native session isn't ready (web, older dev
 * clients, still signing in), so the caller saves through the web SDK instead.
 */
export class NativeChatWriteService {
  private static instance: NativeChatWriteService;
  private modulePromise: Promise<NativeFirestoreModule | null> | null = null;
  // Chats already prepared since the app started, so going back and forth doesn't read again.
  private readonly preparedChats = new Set<string>();

  public static getInstance(): NativeChatWriteService {
    return this.instance ??= new NativeChatWriteService();
  }

  /** True when a message from this user can be saved natively right now (never waits for sign-in). */
  public isReady(senderId: string): boolean {
    if (Platform.OS === 'web') return false;
    const session = nativeSessionService.getSnapshot();
    return session.status === 'ready' && session.uid === senderId;
  }

  /**
   * When a chat opens: loads the native SDK and reads the chat's own record once, which opens the native
   * connection, so the first message sent there doesn't wait for either. A failed read changes nothing.
   */
  public prepare(senderId: string, chatId: string): void {
    if (!this.isReady(senderId) || this.preparedChats.has(chatId)) return;
    this.preparedChats.add(chatId);
    void this.loadModule().then(async (firestore) => {
      if (!firestore) return;
      const database = firestore.getFirestore();
      await firestore.getDoc(firestore.doc(database, 'chats', chatId));
    }).catch((error: unknown) => {
      this.preparedChats.delete(chatId);
      console.warn('[NativeChatWriteService.prepare] Error:', error instanceof Error ? error.message : String(error));
    });
  }

  /** Saves the message and the chat summary in one batch. False when it didn't try (see isReady). */
  public async commitMessage(write: NativeChatMessageWrite): Promise<boolean> {
    if (!this.isReady(write.senderId)) return false;
    const firestore = await this.loadModule();
    if (!firestore || !this.isReady(write.senderId)) return false;
    const database = firestore.getFirestore();
    const batch = firestore.writeBatch(database);
    batch.set(firestore.doc(database, 'chats', write.chatId, 'messages', write.messageId), this.toNative(write.message, firestore) as DocumentData);
    // 7.4: unread counts are per person (the old single unreadCount was shared by both people).
    batch.set(firestore.doc(database, 'chats', write.chatId), {
      participants: [write.senderId, write.receiverId],
      lastMessageTime: this.toNative(write.lastMessageTime, firestore),
      lastMessage: write.lastMessage,
      lastMessageSenderId: write.senderId,
      unreadCounts: { [write.receiverId]: firestore.increment(1) },
      updatedAt: firestore.serverTimestamp(),
    }, { merge: true });
    await batch.commit();
    return true;
  }

  private loadModule(): Promise<NativeFirestoreModule | null> {
    this.modulePromise ??= import('@react-native-firebase/firestore').catch((error: unknown) => {
      console.warn('[NativeChatWriteService.loadModule] Error: native Firestore unavailable:', error instanceof Error ? error.message : String(error));
      return null;
    });
    return this.modulePromise;
  }

  /** The native SDK stores only its own Timestamp class as a timestamp; a web one would be saved as a plain map. */
  private toNative(value: unknown, firestore: NativeFirestoreModule): unknown {
    if (value instanceof WebTimestamp) return new firestore.Timestamp(value.seconds, value.nanoseconds);
    if (Array.isArray(value)) return value.map((item) => this.toNative(item, firestore));
    if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, this.toNative(item, firestore)]));
    }
    return value;
  }
}

export const nativeChatWriteService = NativeChatWriteService.getInstance();
