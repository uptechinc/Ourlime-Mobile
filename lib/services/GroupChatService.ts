import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth } from '@/lib/firebaseConfig';
import { chatDataService } from './ChatDataService';
import { localCacheService } from './LocalCacheService';
import type {
  GroupChatAction,
  GroupChatHome,
  GroupChatInput,
  GroupChatResult,
  GroupMessageDraft,
} from '@/lib/types/groupChat';

export type GroupChatRequestInput<TAction extends GroupChatAction> = Extract<GroupChatInput, { action: TAction }>;

export const GROUP_CHATS_CACHE = 'groupChats';
const HOME_CACHE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const readField = (error: unknown, field: 'code' | 'message'): string => {
  if (typeof error !== 'object' || error === null || !(field in error)) return '';
  const value = (error as { code?: unknown; message?: unknown })[field];
  return typeof value === 'string' ? value : '';
};

/** True when a request failed only because the phone has no connection. */
export function isGroupChatOffline(error: unknown): boolean {
  return /unavailable|deadline-exceeded|network/i.test(readField(error, 'code')) || /network request failed/i.test(readField(error, 'message'));
}

/** True when the server or the rules say this person may not do or see this. */
export function isGroupChatRefusal(error: unknown): boolean {
  return /permission-denied|not-found/i.test(readField(error, 'code'));
}

/** The server's own sentence when it sent one, otherwise the fallback. */
export function groupChatErrorMessage(error: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (isGroupChatOffline(error)) return 'No connection. Check your internet and try again.';
  const code = readField(error, 'code');
  if (code.endsWith('unauthenticated')) return 'Sign in with a verified account to continue.';
  const message = readField(error, 'message');
  // One word is a bare code ("not-found", "internal"): the call itself failed, such as on a server without this function.
  return code.startsWith('functions/') && message && !/^[a-z_-]+$/i.test(message) ? message : fallback;
}

/**
 * App client for the manageGroupChats Cloud Function (community chats). The app never writes these records itself.
 * Live reads are in GroupChatLiveService and GroupChatMessageService; the person's own rows in GroupChatResourceService.
 */
export class GroupChatService {
  private static instance: GroupChatService;

  private constructor() {}

  public static getInstance(): GroupChatService {
    if (!GroupChatService.instance) GroupChatService.instance = new GroupChatService();
    return GroupChatService.instance;
  }

  /** Any action of the contract, typed by its name: call({ action: 'join', chatId }). */
  public async call<TAction extends GroupChatAction>(input: GroupChatRequestInput<TAction>): Promise<GroupChatResult[TAction]> {
    const callable = httpsCallable<GroupChatRequestInput<TAction>, GroupChatResult[TAction]>(getFunctions(app, 'us-central1'), 'manageGroupChats');
    return (await callable(input)).data;
  }

  /** An id for a message or import made on this phone (a UUID); sending again with the same id never doubles it. */
  public newId(): string {
    return chatDataService.newMessageId();
  }

  public async send(chatId: string, messageId: string, draft: GroupMessageDraft): Promise<GroupChatResult['send']> {
    return this.call<'send'>({ action: 'send', chatId, messageId, draft });
  }

  /** Never throws: a lost typing ping doesn't matter. */
  public async setTyping(chatId: string, isTyping: boolean): Promise<void> {
    await this.call<'typing'>({ action: 'typing', chatId, isTyping }).catch(() => undefined);
  }

  /** A Community's chats from the server; the answer is kept on the phone for getCachedHome. */
  public async loadHome(communityId: string): Promise<GroupChatHome> {
    const userId = auth.currentUser?.uid;
    const home = await this.call<'home'>({ action: 'home', communityId });
    if (userId) void localCacheService.write(userId, GROUP_CHATS_CACHE, `home:${communityId}`, home, { expiresAt: Date.now() + HOME_CACHE_TTL_MS });
    return home;
  }

  public async getCachedHome(communityId: string): Promise<GroupChatHome | null> {
    const userId = auth.currentUser?.uid;
    if (!userId) return null;
    const cached = await localCacheService.read<GroupChatHome>(userId, GROUP_CHATS_CACHE, `home:${communityId}`);
    return cached && !cached.isExpired ? cached.data : null;
  }
}

export const groupChatService = GroupChatService.getInstance();
