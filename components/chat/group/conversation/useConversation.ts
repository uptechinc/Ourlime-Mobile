import { useCallback, useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { toast } from 'sonner-native';
import { buildTimelineItems, canMentionEveryone, describeGroupMessage, everyoneReadUntil, firstNameOf, type PollDraft } from '@/components/chat/group/conversation/conversationRules';
import { mentionableMembers } from '@/components/chat/group/conversation/mentionRules';
import type { ConversationDialog, ConversationHandlers, ConversationRights } from '@/components/chat/group/conversation/conversationTypes';
import { useConversationPeople } from '@/components/chat/group/conversation/useConversationPeople';
import { useMessageJump } from '@/components/chat/group/conversation/useMessageJump';
import { useMessageSelection } from '@/components/chat/group/conversation/useMessageSelection';
import { usePinnedMessages } from '@/components/chat/group/conversation/usePinnedMessages';
import { useStableHandlers } from '@/components/chat/group/conversation/useStableHandlers';
import { useStarredMessages } from '@/components/chat/group/conversation/useStarredMessages';
import { useUnreadMentions } from '@/components/chat/group/conversation/useUnreadMentions';
import { activePins, contactText, eventText } from '@/lib/chat/groupMessageFeatures';
import { useGroupChat, useGroupChatMembers } from '@/lib/hooks/useGroupChat';
import { useGroupChatMessages } from '@/lib/hooks/useGroupChatMessages';
import { useGroupChatRead } from '@/lib/hooks/useGroupChatRead';
import { useGroupChatSender, type GroupOutgoingContent } from '@/lib/hooks/useGroupChatSender';
import { useGroupChatTyping } from '@/lib/hooks/useGroupChatTyping';
import { useGroupMessageActions } from '@/lib/hooks/useGroupMessageActions';
import { useMuteClock } from '@/lib/hooks/useMuteClock';
import { useUnsentGroupMessages } from '@/lib/hooks/useUnsentGroupMessages';
import { notifyBusy } from '@/lib/messaging/chatBusy';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { placeNameText } from '@/lib/messaging/placeName';
import { startPrivateReply } from '@/lib/messaging/privateReply';
import { describeTyping } from '@/lib/messaging/typingText';
import { groupChatErrorMessage } from '@/lib/services/GroupChatService';
import { interactionFeedbackService } from '@/lib/services/InteractionFeedbackService';
import { useResourceStore } from '@/lib/store/useResourceStore';
import { GROUP_CHAT_LIMITS, type GroupChatPerson, type GroupEventInput, type GroupLocation, type GroupTaskLink } from '@/lib/types/groupChat';

/** The same list while its ids are the same. */
function useSameIds(ids: readonly string[]): string[] {
  const key = ids.join();
  return useMemo(() => (key ? key.split(',') : []), [key]);
}

/** Everything the community conversation screen shows and does. */
export function useConversation(chatId: string, userId: string) {
  const router = useRouter();
  const state = useGroupChat(chatId, userId);
  const { chat, row, isAdmin, canSend, canEditInfo, canSeeMembers } = state;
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
  const writerIds = useSameIds(canSeeMembers ? [] : [...new Set(messages.map((message) => message.senderId))].sort());
  const mentionable = useMemo(() => mentionableMembers(members, canSeeMembers, new Set(writerIds)), [canSeeMembers, members, writerIds]);
  const me = membersById.get(userId);
  const author = useMemo(() => ({ userId, name: me?.name ?? '', profileImage: me?.profileImage ?? '' }), [me?.name, me?.profileImage, userId]);
  const sender = useGroupChatSender({ chatId, author, addMessage, removeMessage, newestLoadedTime, outbox });
  const actions = useGroupMessageActions(chatId, userId, patchMessage);
  const { starredIds, toggleStar } = useStarredMessages(userId, chatId);
  const now = useMuteClock(Object.values(chat?.pinnedUntil ?? {}));
  const pinnedIds = useSameIds(chat ? activePins(chat, now) : []);
  const pinnedMessages = usePinnedMessages(chatId, pinnedIds, messages, userId);
  const { timelineRef, highlightedId, goToMessage } = useMessageJump(timeline.jumpToMessage);
  const selection = useMessageSelection(messages, userId);
  const { mentionIds, markMentionsSeen } = useUnreadMentions(messages, userId, unreadFrom);
  const friends = useResourceStore((store) => store.conversations.data);
  const friendIds = useMemo(() => new Set((friends ?? []).map((person) => person.uid)), [friends]);

  const [replyTo, setReplyTo] = useState<GroupTimelineMessage | null>(null);
  const [editing, setEditing] = useState<GroupTimelineMessage | null>(null);
  const [dialog, setDialog] = useState<ConversationDialog | null>(null);

  const items = useMemo(() => buildTimelineItems(messages, { viewerId: userId, unreadFrom: isLive ? unreadFrom : null, hasOlder, typingUserIds: isLive ? typingUserIds : [] }), [hasOlder, isLive, messages, typingUserIds, unreadFrom, userId]);
  const rights = useMemo((): ConversationRights => ({
    isAdmin, canSend, canPin: canEditInfo, canSeePeople: canSeeMembers, hasReplies: chat?.kind === 'announcements', friendIds,
  }), [canEditInfo, canSeeMembers, canSend, chat?.kind, friendIds, isAdmin]);

  const togglePin = async (message: GroupTimelineMessage): Promise<void> => {
    const isPinned = pinnedIds.includes(message.id);
    if (!isPinned && pinnedIds.length >= GROUP_CHAT_LIMITS.pinnedMessages) {
      toast(`Up to ${GROUP_CHAT_LIMITS.pinnedMessages} messages can be pinned. Unpin one first.`);
      return;
    }
    if (!isPinned) setDialog({ kind: 'pin', message });
    else if (await actions.pin(message, false)) toast.success('Message unpinned');
  };

  const remove = (removed: readonly GroupTimelineMessage[], forEveryone: boolean): void => {
    if (removed.some((message) => message.id === replyTo?.id)) setReplyTo(null);
    if (removed.some((message) => message.id === editing?.id)) setEditing(null);
    removed.forEach((message) => void actions.remove(message, forEveryone));
  };

  /** Stars all of them, or takes the star off when all have one. */
  const toggleStars = (starred: readonly GroupTimelineMessage[]): void => {
    const isEveryStarred = starred.every((message) => starredIds.has(message.id));
    starred.filter((message) => starredIds.has(message.id) === isEveryStarred).forEach((message) => toggleStar(message.id));
  };

  const replyPrivately = (message: GroupTimelineMessage): void => {
    startPrivateReply({
      userId: message.senderId,
      messageId: message.id,
      text: describeGroupMessage(message).slice(0, 200),
      timestamp: message.timestamp,
      group: { originalSenderName: people.get(message.senderId)?.name || message.senderName, groupChatId: chatId, groupName: chat?.name ?? '', groupCommunityId: chat?.communityId ?? '' },
    });
    router.push({ pathname: '/chat/[id]', params: { id: message.senderId } });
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
    replyPrivately,
    showReactions: (message) => setDialog({ kind: 'reactions', message }),
    forward: (forwarded) => setDialog({ kind: 'forward', messages: forwarded }),
    toggleStar: toggleStars,
    select: (chosen) => (selection.isSelecting ? selection.toggle(chosen) : selection.start(chosen)),
    edit: (message) => { setReplyTo(null); setEditing(message); },
    report: (message) => setDialog({ kind: 'report', message }),
    remove,
    retry: (message) => void retry(message),
    discard: (message) => sender.discard(message.id),
    togglePin: (message) => void togglePin(message),
    showReaders: (message) => setDialog({ kind: 'readers', message }),
    makeTask: (message) => setDialog({ kind: 'task', message }),
    vote: (message, optionIds) => void actions.vote(message, optionIds),
    showVotes: (message) => setDialog({ kind: 'votes', message }),
    closePoll: (message) => void actions.closePoll(message),
    addPollOption: (message) => setDialog({ kind: 'pollOption', message }),
    respond: (message, response) => void actions.respond(message, response),
    showResponses: (message) => setDialog({ kind: 'responses', message }),
    editEvent: (message) => setDialog({ kind: 'event', message }),
    cancelEvent: (message) => setDialog({ kind: 'cancelEvent', message }),
    showReplies: (message) => setDialog({ kind: 'replies', message }),
    openAlbum: (album, index) => setDialog({ kind: 'album', messages: album, index }),
    goToMessage: (messageId) => void goToMessage(messageId),
    openImage: (url) => setDialog({ kind: 'image', url }),
    openVideo: (attachment) => setDialog({ kind: 'video', attachment }),
    openDocument: (attachment) => setDialog({ kind: 'document', attachment }),
  });

  return {
    ...state, members, mentionable, people, timeline, isLive, items, rights, handlers, sender, starredIds, pinnedIds, pinnedMessages,
    typingText: describeTyping(typingUserIds.map((id) => firstNameOf(people.get(id)?.name ?? ''))),
    notifyTyping: typing.notifyTyping,
    stopTyping: typing.stopTyping,
    canMentionAll: canMentionEveryone(chat?.memberCount ?? members.length, isAdmin),
    readUntil: useMemo(() => everyoneReadUntil(members, userId), [members, userId]),
    timelineRef, highlightedId, goToMessage,
    replyTo, editing, dialog, selection, mentionIds, markMentionsSeen, actions,
    setDialog,
    clearReply: useCallback(() => setReplyTo(null), []),
    clearEdit: useCallback(() => setEditing(null), []),
    saveEdit: actions.edit,
    sendPoll: (poll: PollDraft) => void post({ message: '', poll }),
    // The text is what apps that do not know events show; the time in it is this phone's.
    sendEvent: (event: GroupEventInput) => void post({ message: eventText(event), event }),
    sendLocation: (location: GroupLocation) => void post({ message: '', location }),
    sendPlaceName: (name: string) => void post({ message: placeNameText(name) }),
    sendContact: (person: GroupChatPerson) => {
      const contactCard = { userId: person.userId, name: person.name, userName: person.userName, profileImage: person.profileImage };
      void post({ message: contactText(contactCard), contact: { userId: person.userId }, contactCard });
    },
    pinFor: async (message: GroupTimelineMessage, durationMs: number): Promise<void> => {
      if (await actions.pin(message, true, durationMs)) toast.success('Message pinned');
    },
    /** Posts the new task in the chat. The card says it all, so it does not quote the message it came from. */
    shareTask: (task: GroupTaskLink) => {
      if (canSend) void post({ message: '', task });
      else toast.success('Task created');
    },
  };
}

export type Conversation = ReturnType<typeof useConversation>;
