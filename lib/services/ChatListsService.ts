import { arrayRemove, arrayUnion, collection, deleteDoc, doc, limit, onSnapshot, query, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebaseConfig';
import { FAVORITES_NAME, MAX_CHAT_LISTS, orderChatLists } from '@/lib/messaging/chatLists';
import { FAVORITES_LIST_ID, type ChatList } from '@/lib/types/groupChat';

/** The person's own chat lists, users/{uid}/chatLists. Only they can read and write them, so the app saves them itself. */
export class ChatListsService {
  private static instance: ChatListsService;

  private constructor() {}

  public static getInstance(): ChatListsService {
    if (!ChatListsService.instance) ChatListsService.instance = new ChatListsService();
    return ChatListsService.instance;
  }

  public subscribe(userId: string, onLists: (lists: ChatList[]) => void): () => void {
    return onSnapshot(query(this.lists(userId), limit(MAX_CHAT_LISTS)), (snapshot) => onLists(orderChatLists(snapshot.docs.map((list) => {
      const data = list.data();
      return {
        id: list.id,
        name: list.id === FAVORITES_LIST_ID ? FAVORITES_NAME : typeof data.name === 'string' ? data.name : '',
        chatIds: Array.isArray(data.chatIds) ? data.chatIds.filter((chatId): chatId is string => typeof chatId === 'string') : [],
        createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
      };
    }))), (error) => {
      // The chips stay as they were; every chat is still under All.
      console.warn('[ChatListsService.subscribe] Error:', error.message);
    });
  }

  public async create(userId: string, name: string, chatIds: string[]): Promise<void> {
    await setDoc(doc(this.lists(userId)), { name, chatIds, createdAt: Date.now() });
  }

  public async rename(userId: string, listId: string, name: string): Promise<void> {
    await updateDoc(doc(this.lists(userId), listId), { name });
  }

  public async remove(userId: string, listId: string): Promise<void> {
    await deleteDoc(doc(this.lists(userId), listId));
  }

  /** Puts chats in a list or takes them out. The first favorite also makes the Favorites list. */
  public async setChats(userId: string, list: ChatList, chatIds: string[], isIn: boolean): Promise<void> {
    if (list.id === FAVORITES_LIST_ID && isIn) {
      await setDoc(doc(this.lists(userId), list.id), { name: FAVORITES_NAME, chatIds: arrayUnion(...chatIds), createdAt: list.createdAt || Date.now() }, { merge: true });
      return;
    }
    await updateDoc(doc(this.lists(userId), list.id), { chatIds: isIn ? arrayUnion(...chatIds) : arrayRemove(...chatIds) });
  }

  private lists(userId: string) {
    return collection(db, 'users', userId, 'chatLists');
  }
}

export const chatListsService = ChatListsService.getInstance();
