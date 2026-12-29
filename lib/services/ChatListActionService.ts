import { messagingService } from '@/lib/messaging/MessagingService';
import type { ConversationEntry } from '@/lib/messaging/MessagingService';
import { isMuteActive } from '@/lib/messaging/muteState';
import type { ChatListItem, CommunityChatItem, PersonChatItem } from '@/lib/messaging/chatList';
import { settleAll } from '@/lib/utils/settleAll';
import { chatDataService } from './ChatDataService';
import { conversationResourceService } from './ConversationResourceService';
import { groupChatResourceService, type GroupChatPreferences } from './GroupChatResourceService';

type PersonChanges = Partial<Pick<ConversationEntry, 'isPinned' | 'isArchived' | 'isMuted' | 'mutedUntil' | 'unreadCount'>>;

const split = (items: readonly ChatListItem[]): { people: PersonChatItem[]; chats: CommunityChatItem[] } => ({
  people: items.filter((item): item is PersonChatItem => item.kind === 'person'),
  chats: items.filter((item): item is CommunityChatItem => item.kind === 'community'),
});

/**
 * Changes to several chats of the list at once, for 1:1 and community chats alike. Every method shows the change
 * immediately, puts back the rows that could not be saved, and answers with how many those were.
 */
export class ChatListActionService {
  private static instance: ChatListActionService;

  private constructor() {}

  public static getInstance(): ChatListActionService {
    if (!ChatListActionService.instance) ChatListActionService.instance = new ChatListActionService();
    return ChatListActionService.instance;
  }

  public async setPinned(userId: string, items: readonly ChatListItem[], isPinned: boolean): Promise<number> {
    return this.change(userId, items, { isPinned }, (peerId) => chatDataService.updateConversation(peerId, isPinned ? 'pin' : 'unpin'), { isPinned });
  }

  public async setArchived(userId: string, items: readonly ChatListItem[], isArchived: boolean): Promise<number> {
    return this.change(userId, items, { isArchived }, (peerId) => chatDataService.updateConversation(peerId, isArchived ? 'archive' : 'unarchive'), { isArchived });
  }

  /** mutedUntil: milliseconds, MUTED_ALWAYS for always, 0 to unmute. */
  public async setMuted(userId: string, items: readonly ChatListItem[], mutedUntil: number): Promise<number> {
    const until = mutedUntil === 0 ? null : mutedUntil;
    return this.change(userId, items, { isMuted: isMuteActive(until), mutedUntil: until }, (peerId) => messagingService.setMuteUntil(peerId, until), { mutedUntil });
  }

  public async markUnread(userId: string, items: readonly ChatListItem[]): Promise<number> {
    const { people, chats } = split(items);
    const [failedPeople, results] = await Promise.all([
      this.changePeople(userId, people, { unreadCount: 1 }, (peerId) => chatDataService.updateConversation(peerId, 'unread')),
      settleAll(chats.map(({ chat }) => groupChatResourceService.markUnread(chat.chatId))),
    ]);
    return failedPeople + results.filter((result) => result.status === 'rejected').length;
  }

  /** Community chats save "read" in the background and never fail visibly. */
  public async markRead(userId: string, items: readonly ChatListItem[]): Promise<number> {
    const { people, chats } = split(items);
    chats.forEach(({ chat }) => groupChatResourceService.markRead(chat.chatId, chat.lastActivityAt));
    return this.changePeople(userId, people, { unreadCount: 0 }, (peerId) => chatDataService.updateConversation(peerId, 'read'));
  }

  /** Removes the messages for this person only. A 1:1 chat also leaves the list until someone writes again. */
  public async clear(userId: string, items: readonly ChatListItem[]): Promise<number> {
    const { people, chats } = split(items);
    const [failedPeople, results] = await Promise.all([
      this.clearPeople(userId, people),
      // Only what this phone has shown is cleared: a message that has not arrived yet stays.
      settleAll(chats.map(({ chat }) => groupChatResourceService.clearChat(chat.chatId, chat.lastActivityAt))),
    ]);
    return failedPeople + results.filter((result) => result.status === 'rejected').length;
  }

  /** Rejects with the server's reason when a single chat was refused, so it can be shown. */
  public async leave(items: readonly ChatListItem[]): Promise<number> {
    const chats = split(items).chats.filter(({ chat }) => chat.kind !== 'announcements');
    const results = await settleAll(chats.map(({ chat }) => groupChatResourceService.leaveChat(chat.chatId)));
    const failed = results.filter((result): result is PromiseRejectedResult => result.status === 'rejected');
    if (chats.length === 1 && failed.length === 1) throw failed[0].reason;
    return failed.length;
  }

  private async change(
    userId: string,
    items: readonly ChatListItem[],
    personChanges: PersonChanges,
    save: (peerId: string) => Promise<unknown>,
    preferences: GroupChatPreferences,
  ): Promise<number> {
    const { people, chats } = split(items);
    const [failedPeople, failedChats] = await Promise.all([
      this.changePeople(userId, people, personChanges, save),
      groupChatResourceService.setPreferences(chats.map(({ chat }) => chat.chatId), preferences).then(() => 0).catch((error: unknown) => {
        console.warn('[ChatListActionService.change] Error:', error instanceof Error ? error.message : error);
        return chats.length;
      }),
    ]);
    return failedPeople + failedChats;
  }

  private async changePeople(userId: string, items: readonly PersonChatItem[], changes: PersonChanges, save: (peerId: string) => Promise<unknown>): Promise<number> {
    items.forEach(({ person }) => void conversationResourceService.patchConversation(userId, person.uid, changes));
    const results = await settleAll(items.map(({ person }) => save(person.uid)));
    let failedCount = 0;
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') return;
      failedCount += 1;
      const { person } = items[index];
      const before: PersonChanges = { isPinned: person.isPinned, isArchived: person.isArchived, isMuted: person.isMuted, mutedUntil: person.mutedUntil, unreadCount: person.unreadCount };
      const changedFields = Object.keys(changes) as (keyof PersonChanges)[];
      void conversationResourceService.patchConversation(userId, person.uid, Object.fromEntries(changedFields.map((field) => [field, before[field]])));
    });
    return failedCount;
  }

  private async clearPeople(userId: string, items: readonly PersonChatItem[]): Promise<number> {
    // The rows go first so the list never flickers, then each chat's history.
    await Promise.all(items.map(({ person }) => conversationResourceService.removeConversation(userId, person.uid)));
    const results = await settleAll(items.map(({ person }) => messagingService.clearChatHistory(
      messagingService.getChatRoomId(userId, person.uid),
      // The newest message the row shows: one that hasn't arrived on this phone yet isn't deleted.
      person.hasMessageTime === false ? null : person.lastMessageTime ?? null,
    )));
    let failedCount = 0;
    for (const [index, result] of results.entries()) {
      if (result.status === 'rejected') {
        failedCount += 1;
        console.error('[ChatListActionService.clearPeople] Error:', result.reason);
      }
      await conversationResourceService.finishRemoval(userId, items[index].person.uid, result.status === 'fulfilled' ? result.value : null).catch(() => undefined);
    }
    return failedCount;
  }
}

export const chatListActionService = ChatListActionService.getInstance();
