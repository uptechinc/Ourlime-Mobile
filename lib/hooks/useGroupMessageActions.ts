import { useMemo } from 'react';
import { toast } from 'sonner-native';
import { toggleGroupReaction, voteInGroupPoll, type GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { groupChatErrorMessage, groupChatService } from '@/lib/services/GroupChatService';

/** Each one answers whether it was saved. When it wasn't, the message is back as it was and a toast says why. */
export type GroupMessageActions = {
  react: (message: GroupTimelineMessage, emoji: string) => Promise<boolean>;
  edit: (message: GroupTimelineMessage, text: string) => Promise<boolean>;
  remove: (message: GroupTimelineMessage, forEveryone: boolean) => Promise<boolean>;
  /** The full choice; an empty list takes the vote back. */
  vote: (message: GroupTimelineMessage, optionIds: string[]) => Promise<boolean>;
  closePoll: (message: GroupTimelineMessage) => Promise<boolean>;
  /** Shows once the chat itself updates. */
  pin: (message: GroupTimelineMessage, pinned: boolean) => Promise<boolean>;
};

type PatchMessage = (messageId: string, update: (message: GroupTimelineMessage) => GroupTimelineMessage) => void;

/** What a person can do to a message in a community chat. `patchMessage` comes from useGroupChatMessages. */
export function useGroupMessageActions(chatId: string, userId: string, patchMessage: PatchMessage): GroupMessageActions {
  return useMemo(() => {
    const change = async (message: GroupTimelineMessage, changes: Partial<GroupTimelineMessage>, request: () => Promise<unknown>, failure: string): Promise<boolean> => {
      patchMessage(message.id, (current) => ({ ...current, ...changes }));
      try {
        await request();
        return true;
      } catch (error: unknown) {
        console.error('[useGroupMessageActions] Error:', error);
        // Only what this action changed goes back; anything else that arrived meanwhile stays.
        const before = Object.fromEntries(Object.keys(changes).map((key) => [key, message[key as keyof GroupTimelineMessage]]));
        patchMessage(message.id, (current) => ({ ...current, ...before }));
        toast.error(groupChatErrorMessage(error, failure));
        return false;
      }
    };
    return {
      react: (message, emoji) => change(message, { reactions: toggleGroupReaction(message.reactions, emoji, userId) },
        () => groupChatService.call<'react'>({ action: 'react', chatId, messageId: message.id, emoji }), 'The reaction could not be saved.'),
      edit: (message, text) => change(message, { message: text.trim(), isEdited: true },
        () => groupChatService.call<'edit'>({ action: 'edit', chatId, messageId: message.id, message: text.trim() }), 'The message could not be edited.'),
      remove: (message, forEveryone) => change(message,
        forEveryone ? { isDeletedForEveryone: true, ...(message.senderId === userId ? {} : { deletedBy: userId }) } : { deletedFor: [...(message.deletedFor ?? []), userId] },
        () => groupChatService.call<'delete_message'>({ action: 'delete_message', chatId, messageId: message.id, forEveryone }), 'The message could not be deleted.'),
      vote: (message, optionIds) => change(message, message.poll ? { poll: voteInGroupPoll(message.poll, optionIds, userId) } : {},
        () => groupChatService.call<'vote'>({ action: 'vote', chatId, messageId: message.id, optionIds }), 'Your vote could not be saved.'),
      closePoll: (message) => change(message, message.poll ? { poll: { ...message.poll, closed: true } } : {},
        () => groupChatService.call<'close_poll'>({ action: 'close_poll', chatId, messageId: message.id }), 'The poll could not be closed.'),
      pin: (message, pinned) => change(message, {},
        () => groupChatService.call<'pin_message'>({ action: 'pin_message', chatId, messageId: message.id, pinned }), pinned ? 'The message could not be pinned.' : 'The message could not be unpinned.'),
    };
  }, [chatId, patchMessage, userId]);
}
