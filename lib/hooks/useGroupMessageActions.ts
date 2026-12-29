import { useMemo } from 'react';
import { toast } from 'sonner-native';
import { toggleGroupReaction, voteInGroupPoll, type GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { groupChatErrorMessage, groupChatService } from '@/lib/services/GroupChatService';
import type { GroupEventInput, GroupEventResponse } from '@/lib/types/groupChat';

/** Each one answers whether it was saved. When it wasn't, the message is back as it was and a toast says why. */
export type GroupMessageActions = {
  react: (message: GroupTimelineMessage, emoji: string) => Promise<boolean>;
  edit: (message: GroupTimelineMessage, text: string) => Promise<boolean>;
  remove: (message: GroupTimelineMessage, forEveryone: boolean) => Promise<boolean>;
  /** The full choice; an empty list takes the vote back. */
  vote: (message: GroupTimelineMessage, optionIds: string[]) => Promise<boolean>;
  closePoll: (message: GroupTimelineMessage) => Promise<boolean>;
  /** Shows once the message itself updates: the server gives the option its id. */
  addPollOption: (message: GroupTimelineMessage, text: string) => Promise<boolean>;
  respond: (message: GroupTimelineMessage, response: GroupEventResponse) => Promise<boolean>;
  updateEvent: (message: GroupTimelineMessage, event: GroupEventInput) => Promise<boolean>;
  cancelEvent: (message: GroupTimelineMessage) => Promise<boolean>;
  /** Shows once the chat itself updates. durationMs: one of PIN_DURATIONS, only when pinning. */
  pin: (message: GroupTimelineMessage, pinned: boolean, durationMs?: number) => Promise<boolean>;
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
      addPollOption: (message, text) => change(message, {},
        () => groupChatService.call<'add_poll_option'>({ action: 'add_poll_option', chatId, messageId: message.id, text: text.trim() }), 'The option could not be added.'),
      respond: (message, response) => change(message, message.event ? { event: { ...message.event, responses: { ...message.event.responses, [userId]: response } } } : {},
        () => groupChatService.call<'respond_event'>({ action: 'respond_event', chatId, messageId: message.id, response }), 'Your answer could not be saved.'),
      updateEvent: (message, event) => change(message, message.event ? { event: { ...event, responses: message.event.responses, isCancelled: false } } : {},
        () => groupChatService.call<'update_event'>({ action: 'update_event', chatId, messageId: message.id, event }), 'The event could not be changed.'),
      cancelEvent: (message) => change(message, message.event ? { event: { ...message.event, isCancelled: true } } : {},
        () => groupChatService.call<'cancel_event'>({ action: 'cancel_event', chatId, messageId: message.id }), 'The event could not be cancelled.'),
      pin: (message, pinned, durationMs) => change(message, {},
        () => groupChatService.call<'pin_message'>({ action: 'pin_message', chatId, messageId: message.id, pinned, ...(pinned && durationMs ? { durationMs } : {}) }), pinned ? 'The message could not be pinned.' : 'The message could not be unpinned.'),
    };
  }, [chatId, patchMessage, userId]);
}
