import { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner-native';
import { buildTimelineItems, canMentionEveryone, everyoneReadUntil, firstNameOf, type PollDraft } from '@/components/chat/group/conversation/conversationRules';
import type { ConversationDialog, ConversationHandlers, ConversationRights } from '@/components/chat/group/conversation/conversationTypes';
import { useConversationPeople } from '@/components/chat/group/conversation/useConversationPeople';
import { useMessageJump } from '@/components/chat/group/conversation/useMessageJump';
import { usePinnedMessages } from '@/components/chat/group/conversation/usePinnedMessages';
import { useStableHandlers } from '@/components/chat/group/conversation/useStableHandlers';
import { useStarredMessages } from '@/components/chat/group/conversation/useStarredMessages';
import { useGroupChat, useGroupChatMembers } from '@/lib/hooks/useGroupChat';
import { useGroupChatMessages } from '@/lib/hooks/useGroupChatMessages';
import { useGroupChatRead } from '@/lib/hooks/useGroupChatRead';
import { useGroupChatSender, type GroupOutgoingContent } from '@/lib/hooks/useGroupChatSender';
import { useGroupChatTyping } from '@/lib/hooks/useGroupChatTyping';
import { useGroupMessageActions } from '@/lib/hooks/useGroupMessageActions';
import { useUnsentGroupMessages } from '@/lib/hooks/useUnsentGroupMessages';
import { notifyBusy } from '@/lib/messaging/chatBusy';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { describeTyping } from '@/lib/messaging/typingText';
import { groupChatErrorMessage } from '@/lib/services/GroupChatService';
import { interactionFeedbackService } from '@/lib/services/InteractionFeedbackService';
import { GROUP_CHAT_LIMITS, type GroupTaskLink } from '@/lib/types/groupChat';

/** The same list while its ids are the same. */
function useSameIds(ids: readonly string[]): string[] {
  const key = ids.join();
  return useMemo(() => (key ? key.split(',') : []), [key]);
}

/** Everything the community conversation screen shows and does. */
export function useConversation(chatId: string, userId: string) {
  const state = useGroupChat(chatId, userId);
  const { chat, row, isAdmin, canSend, canEditInfo } = state;
  const { members, membersById } = useGroupChatMembers(chatId);
  const people = useConversationPeople(members);
  const loaded = useGroupChatMessages(chatId, userId, row?.clearedAt ?? null);
  const { addMessage, removeMessage, patchMessage, newestLoadedTime, mode, hasOlder } = loaded;
  const isLive = mode === 'live';
  const { messages, outbox } = useUnsentGroupMessages({ chatId, userId, loaded: loaded.messages, isLive, hasOlder, clearedAt: row?.clearedAt ?? null });
  const timeline = { ...loaded, messages };
  const unreadFrom = useGroupChatRead({ chatId, row, messages, isLive });
  const typing = useGroupChatTyping(chatId);
  const typingUserIds = useSameIds(typing.typingUserIds);
  const me = membersById.get(userId);
  const author = useMemo(() => ({ userId, name: me?.name ?? '', profileImage: me?.profileImage ?? '' }), [me?.name, me?.profileImage, userId]);
  const sender = useGroupChatSender({ chatId, author, addMessage, removeMessage, newestLoadedTime, outbox });
  const actions = useGroupMessageActions(chatId, userId, patchMessage);
  const { starredIds, toggleStar } = useStarredMessages(userId, chatId);
  const pinnedIds = useSameIds(chat?.pinnedMessageIds ?? []);
  const pinnedMessages = usePinnedMessages(chatId, pinnedIds, messages, userId);
  const { timelineRef, highlightedId, goToMessage } = useMessageJump(timeline.jumpToMessage);

  const [replyTo, setReplyTo] = useState<GroupTimelineMessage | null>(null);
  const [editing, setEditing] = useState<GroupTimelineMessage | null>(null);
  const [dialog, setDialog] = useState<ConversationDialog | null>(null);

  const items = useMemo(() => buildTimelineItems(messages, { viewerId: userId, unreadFrom: isLive ? unreadFrom : null, hasOlder, typingUserIds: isLive ? typingUserIds : [] }), [hasOlder, isLive, messages, typingUserIds, unreadFrom, userId]);
  const rights = useMemo((): ConversationRights => ({ isAdmin, canSend, canPin: canEditInfo }), [canEditInfo, canSend, isAdmin]);

  const togglePin = async (message: GroupTimelineMessage): Promise<void> => {
    const isPinned = pinnedIds.includes(message.id);
    if (!isPinned && pinnedIds.length >= GROUP_CHAT_LIMITS.pinnedMessages) {
      toast(`Up to ${GROUP_CHAT_LIMITS.pinnedMessages} messages can be pinned. Unpin one first.`);
      return;
    }
    if (await actions.pin(message, !isPinned)) toast.success(isPinned ? 'Message unpinned' : 'Message pinned');
  };

  const retry = async (message: GroupTimelineMessage): Promise<void> => {
    if (sender.needsUpload(message.id) && (sender.uploadProgress !== null || sender.voiceNoteUpload !== null)) { notifyBusy('Another file is still uploading…'); return; }
    try {
      await sender.retry(message, message.id);
    } catch (error: unknown) {
      console.error('[useConversation.retry] Error:', error);
      toast.error(groupChatErrorMessage(error, 'Still not sent. Tap it to try again.'));
    }
  };

  const post = async (content: GroupOutgoingContent): Promise<void> => {
    try {
      await sender.send(content);
      void interactionFeedbackService.play('success');
    } catch (error: unknown) {
      console.error('[useConversation.post] Error:', error);
      toast.error(groupChatErrorMessage(error, 'Message not sent. Tap it to try again.'));
    }
  };

  const handlers = useStableHandlers<ConversationHandlers>({
    reply: (message) => { setEditing(null); setReplyTo(message); },
    react: (message, emoji) => void actions.react(message, emoji),
    forward: (message) => setDialog({ kind: 'forward', message }),
    toggleStar: (message) => toggleStar(message.id),
    edit: (message) => { setReplyTo(null); setEditing(message); },
    report: (message) => setDialog({ kind: 'report', message }),
    remove: (message, forEveryone) => {
      if (replyTo?.id === message.id) setReplyTo(null);
      if (editing?.id === message.id) setEditing(null);
      void actions.remove(message, forEveryone);
    },
    retry: (message) => void retry(message),
    discard: (message) => sender.discard(message.id),
    togglePin: (message) => void togglePin(message),
    showReaders: (message) => setDialog({ kind: 'readers', message }),
    makeTask: (message) => setDialog({ kind: 'task', message }),
    vote: (message, optionIds) => void actions.vote(message, optionIds),
    showVotes: (message) => setDialog({ kind: 'votes', message }),
    closePoll: (message) => void actions.closePoll(message),
    goToMessage: (messageId) => void goToMessage(messageId),
    openImage: (url) => setDialog({ kind: 'image', url }),
    openVideo: (attachment) => setDialog({ kind: 'video', attachment }),
    openDocument: (attachment) => setDialog({ kind: 'document', attachment }),
  });

  return {
    ...state, members, people, timeline, isLive, items, rights, handlers, sender, starredIds, pinnedIds, pinnedMessages,
    typingText: describeTyping(typingUserIds.map((id) => firstNameOf(people.get(id)?.name ?? ''))),
    notifyTyping: typing.notifyTyping,
    stopTyping: typing.stopTyping,
    canMentionAll: canMentionEveryone(chat?.memberCount ?? members.length, isAdmin),
    readUntil: useMemo(() => everyoneReadUntil(members, userId), [members, userId]),
    timelineRef, highlightedId, goToMessage,
    replyTo, editing, dialog,
    setDialog,
    clearReply: useCallback(() => setReplyTo(null), []),
    clearEdit: useCallback(() => setEditing(null), []),
    saveEdit: actions.edit,
    sendPoll: (poll: PollDraft) => void post({ message: '', poll }),
    /** Posts the new task in the chat. The card says it all, so it does not quote the message it came from. */
    shareTask: (task: GroupTaskLink) => {
      if (canSend) void post({ message: '', task });
      else toast.success('Task created');
    },
  };
}

export type Conversation = ReturnType<typeof useConversation>;
