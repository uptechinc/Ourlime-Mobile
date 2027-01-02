import { memo, useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { format } from 'date-fns';
import { Check, Pin } from 'lucide-react-native';
import { toast } from 'sonner-native';
import MessageBubble, { type MessageBubbleProps } from '@/components/chat/MessageBubble';
import AlbumContent from '@/components/chat/group/conversation/AlbumContent';
import EventContent from '@/components/chat/group/conversation/EventContent';
import PollContent from '@/components/chat/group/conversation/PollContent';
import { ContactContent, LocationContent } from '@/components/chat/group/conversation/SharedCardContent';
import TaskLinkContent from '@/components/chat/group/conversation/TaskLinkContent';
import { canForwardMessage, describeGroupMessage, senderKey } from '@/components/chat/group/conversation/conversationRules';
import type { ConversationHandlers, ConversationPeople, ConversationRights } from '@/components/chat/group/conversation/conversationTypes';
import { splitMentions } from '@/components/chat/group/conversation/mentionRules';
import { buildCalendarFile, calendarFileName } from '@/lib/chat/calendarFile';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { groupSenderColor, toBubbleMessage } from '@/lib/messaging/groupChatBubble';
import { isGroupPollClosed, type GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { textFileShareService } from '@/lib/services/TextFileShareService';
import type { GroupEvent } from '@/lib/types/groupChat';

type ConversationMessageRowProps = {
  message: GroupTimelineMessage;
  /** All photos and videos of an album; message is the first. */
  album?: GroupTimelineMessage[];
  /** Messages are being chosen: a tap anywhere on the row chooses this one. */
  isSelecting: boolean;
  isSelected: boolean;
  chatId: string;
  viewerId: string;
  people: ConversationPeople;
  rights: ConversationRights;
  handlers: ConversationHandlers;
  isFirstOfRun: boolean;
  isLastOfRun: boolean;
  isRead: boolean;
  isHighlighted: boolean;
  isStarred: boolean;
  isPinned: boolean;
  /** Just arrived: it slides in. */
  isEntering: boolean;
};

type BubbleActions = Pick<MessageBubbleProps, 'onReply' | 'onReact' | 'onShowReactions' | 'onForward' | 'onToggleStar' | 'onEdit' | 'onReport' | 'onDelete' | 'onRetry' | 'onDiscard' | 'onPressReply' | 'extraActions' | 'renderContent' | 'renderText'>;

async function addToCalendar(messageId: string, event: GroupEvent): Promise<void> {
  try {
    await textFileShareService.share(calendarFileName(event.title), buildCalendarFile(messageId, event), 'text/calendar');
  } catch (error: unknown) {
    console.error('[ConversationMessageRow.addToCalendar] Error:', error);
    toast.error('The event could not be opened in a calendar.');
  }
}

/** One person's message in a community chat. */
const ConversationMessageRow = memo(function ConversationMessageRow({
  message, album, isSelecting, isSelected, chatId, viewerId, people, rights, handlers, isFirstOfRun, isLastOfRun, isRead, isHighlighted, isStarred, isPinned, isEntering,
}: ConversationMessageRowProps) {
  const { colors, isDark } = useAppTheme();
  const isOwn = message.senderId === viewerId;
  const sender = people.get(message.senderId);
  const senderName = sender?.name || message.senderName || 'Someone';
  const { replyTo } = message;
  const replyAuthor = replyTo ? (replyTo.originalSenderId === viewerId ? 'You' : people.get(replyTo.originalSenderId)?.name || replyTo.originalSenderName || 'Someone') + (replyTo.isImported ? ' · Imported' : '') : undefined;
  const { isAdmin, canSend, canPin, canSeePeople, hasReplies, friendIds } = rights;
  const canReplyPrivately = !isOwn && !message.importedBy && friendIds.has(message.senderId);
  const isWaiting = message.localState !== undefined;
  const { accentText } = colors;

  const actions = useMemo((): BubbleActions => {
    const { poll, task, event, location, contact } = message;
    const group = album ?? [message];
    const canChangeEvent = Boolean(event && !event.isCancelled) && !isWaiting && (isOwn || isAdmin);
    const mentionNames = (message.mentions ?? []).map((userId) => people.get(userId)?.name ?? '');
    const canClosePoll = Boolean(poll && !isGroupPollClosed(poll, Date.now())) && (isOwn || isAdmin);
    return {
      ...(canSend ? { onReply: () => handlers.reply(message) } : {}),
      ...(canSend && !message.importedBy && !album && !event && !location && !contact ? { onEdit: () => handlers.edit(message) } : {}),
      ...(group.every(canForwardMessage) ? { onForward: () => handlers.forward(group) } : {}),
      onReact: (_msg, emoji) => handlers.react(message, emoji),
      ...(canSeePeople ? { onShowReactions: () => handlers.showReactions(message) } : {}),
      onToggleStar: () => handlers.toggleStar(group),
      onReport: () => handlers.report(message),
      onDelete: (_msg, forEveryone) => handlers.remove(group, forEveryone),
      onRetry: () => handlers.retry(message),
      onDiscard: () => handlers.discard(message),
      onPressReply: (reply) => handlers.goToMessage(reply.messageId),
      extraActions: () => [
        ...(canReplyPrivately ? [{ icon: 'corner-up-left', label: 'Reply privately', onPress: () => handlers.replyPrivately(message) }] : []),
        ...(hasReplies ? [{ icon: 'message-square', label: 'Reply below', onPress: () => handlers.showReplies(message) }] : []),
        ...(canChangeEvent ? [
          { icon: 'edit-2', label: 'Change event', onPress: () => handlers.editEvent(message) },
          { icon: 'x-circle', label: 'Cancel event', onPress: () => handlers.cancelEvent(message) },
        ] : []),
        { icon: 'check-circle', label: 'Select', onPress: () => handlers.select(group) },
        ...(canPin ? [{ icon: Pin, label: isPinned ? 'Unpin' : 'Pin', onPress: () => handlers.togglePin(message) }] : []),
        ...(isOwn && canSeePeople ? [{ icon: 'eye', label: 'Read by', onPress: () => handlers.showReaders(message) }] : []),
        ...(task || album ? [] : [{ icon: 'check-square', label: 'Make a task', onPress: () => handlers.makeTask(message) }]),
        ...(canClosePoll ? [{ icon: 'stop-circle', label: 'Close poll', onPress: () => handlers.closePoll(message) }] : []),
      ],
      ...(poll || task || event || location || contact || album ? {
        renderContent: (_msg, _isOwn, onLongPress) => {
          const card = { isOwn, onLongPress };
          if (album) return <AlbumContent {...card} album={album} onOpen={(index) => handlers.openAlbum(album, index)} />;
          if (event) return <EventContent {...card} event={event} viewerId={viewerId} isPending={isWaiting} onRespond={(response) => handlers.respond(message, response)} onAddToCalendar={() => void addToCalendar(message.id, event)} onShowResponses={canSeePeople ? () => handlers.showResponses(message) : undefined} />;
          if (location) return <LocationContent {...card} location={location} />;
          if (contact) return <ContactContent {...card} contact={contact} />;
          if (task) return <TaskLinkContent {...card} task={task} />;
          return poll ? (
            <PollContent
              {...card} poll={poll} viewerId={viewerId} isPending={isWaiting} onVote={(optionIds) => handlers.vote(message, optionIds)}
              onShowVotes={canSeePeople ? () => handlers.showVotes(message) : undefined} onAddOption={poll.allowsNewOptions ? () => handlers.addPollOption(message) : undefined}
            />
          ) : null;
        },
      } : {}),
      ...(mentionNames.length > 0 || message.mentionsAll ? {
        renderText: (_msg, text) => splitMentions(text, mentionNames, message.mentionsAll === true).map((part, index) => (
          part.isMention ? <Text key={index} style={{ fontWeight: '800', color: isOwn ? '#ffffff' : accentText }}>{part.text}</Text> : part.text
        )),
      } : {}),
    };
  }, [accentText, album, canPin, canReplyPrivately, canSeePeople, canSend, handlers, hasReplies, isAdmin, isOwn, isPinned, isWaiting, message, people, viewerId]);
  // The album draws the photos and their captions itself.
  const shown = useMemo((): GroupTimelineMessage => {
    if (!album) return message;
    const { attachment: _attachment, ...rest } = message;
    return { ...rest, message: '', ...(album.some((item) => item.localState === 'pending') ? { localState: 'pending' } : {}) };
  }, [album, message]);
  const canBeSelected = !message.isDeletedForEveryone && !isWaiting;
  const replyCount = message.replyCount ?? 0;

  const bubble = (
    <>
      <MessageBubble
        {...actions}
        msg={toBubbleMessage(shown, chatId)}
        currentUserId={viewerId}
        senderName={senderName}
        senderImage={sender?.image || message.senderImage}
        showSenderName={isFirstOfRun}
        senderTag={sender?.tag}
        senderColor={groupSenderColor(senderKey(message), isDark, sender?.colorIndex)}
        avatarColor={groupSenderColor(senderKey(message), false, sender?.colorIndex)}
        // The day is on the line above, so the bubble has only the time.
        timeLabel={`${message.importedBy ? 'Imported · ' : ''}${format(message.timestamp, 'h:mm a')}`}
        showAvatar={isLastOfRun}
        replyAuthorName={replyAuthor}
        replyPreview={replyTo?.originalMessage ?? null}
        isRead={isRead}
        isHighlighted={isHighlighted}
        animateEntry={isEntering}
        isStarred={isStarred}
        showEdited
        deletedText={message.deletedBy ? 'A group admin removed this message' : isOwn ? 'You deleted this message' : 'This message was deleted'}
        canDeleteForEveryone={isAdmin}
        onImagePress={handlers.openImage}
        onPreviewDoc={handlers.openDocument}
        onOpenVideo={handlers.openVideo}
      />
      {hasReplies && !isWaiting && !message.isDeletedForEveryone ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={replyCount > 0 ? `${replyCount} ${replyCount === 1 ? 'reply' : 'replies'}, open` : 'Reply to this announcement'}
          onPress={() => handlers.showReplies(message)}
          style={{ alignSelf: isOwn ? 'flex-end' : 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, marginLeft: isOwn ? 0 : 36 }}
        >
          <Text style={{ color: accentText, fontSize: 13, fontWeight: '700' }}>{replyCount > 0 ? `${replyCount} ${replyCount === 1 ? 'reply' : 'replies'}` : 'Reply'}</Text>
        </Pressable>
      ) : null}
    </>
  );

  if (!isSelecting) return <View style={{ paddingTop: isFirstOfRun ? 8 : 0 }}>{bubble}</View>;
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={`${isOwn ? 'You' : senderName}: ${describeGroupMessage(message)}`}
      accessibilityState={{ checked: isSelected, disabled: !canBeSelected }}
      disabled={!canBeSelected}
      onPress={() => handlers.select(album ?? [message])}
      style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44, paddingTop: isFirstOfRun ? 8 : 0, backgroundColor: isSelected ? colors.successSurface : 'transparent' }}
    >
      <View style={{ width: 24, height: 24, marginLeft: 12, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center', borderColor: isSelected ? '#047857' : colors.icon, backgroundColor: isSelected ? '#047857' : 'transparent', opacity: canBeSelected ? 1 : 0 }}>
        {isSelected ? <Check size={14} color="#ffffff" strokeWidth={3} /> : null}
      </View>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ flex: 1 }}>{bubble}</View>
    </Pressable>
  );
});

export default ConversationMessageRow;
