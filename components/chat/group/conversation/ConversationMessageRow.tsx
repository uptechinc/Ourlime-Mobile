import { memo, useMemo } from 'react';
import { Text, View } from 'react-native';
import { format } from 'date-fns';
import { Pin } from 'lucide-react-native';
import MessageBubble, { type MessageBubbleProps } from '@/components/chat/MessageBubble';
import PollContent from '@/components/chat/group/conversation/PollContent';
import TaskLinkContent from '@/components/chat/group/conversation/TaskLinkContent';
import { canForwardMessage, senderKey } from '@/components/chat/group/conversation/conversationRules';
import type { ConversationHandlers, ConversationPeople, ConversationRights } from '@/components/chat/group/conversation/conversationTypes';
import { splitMentions } from '@/components/chat/group/conversation/mentionRules';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { groupSenderColor, toBubbleMessage } from '@/lib/messaging/groupChatBubble';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';

type ConversationMessageRowProps = {
  message: GroupTimelineMessage;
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

type BubbleActions = Pick<MessageBubbleProps, 'onReply' | 'onReact' | 'onForward' | 'onToggleStar' | 'onEdit' | 'onReport' | 'onDelete' | 'onRetry' | 'onDiscard' | 'onPressReply' | 'extraActions' | 'renderContent' | 'renderText'>;

/** One person's message in a community chat. */
const ConversationMessageRow = memo(function ConversationMessageRow({
  message, chatId, viewerId, people, rights, handlers, isFirstOfRun, isLastOfRun, isRead, isHighlighted, isStarred, isPinned, isEntering,
}: ConversationMessageRowProps) {
  const { colors, isDark } = useAppTheme();
  const isOwn = message.senderId === viewerId;
  const sender = people.get(message.senderId);
  const senderName = sender?.name || message.senderName || 'Someone';
  const { replyTo } = message;
  const replyAuthor = replyTo ? (replyTo.originalSenderId === viewerId ? 'You' : people.get(replyTo.originalSenderId)?.name || replyTo.originalSenderName || 'Someone') + (replyTo.isImported ? ' · Imported' : '') : undefined;
  const { isAdmin, canSend, canPin } = rights;
  const { accentText } = colors;

  const actions = useMemo((): BubbleActions => {
    const { poll, task } = message;
    const mentionNames = (message.mentions ?? []).map((userId) => people.get(userId)?.name ?? '');
    const canClosePoll = Boolean(poll && !poll.closed) && (isOwn || isAdmin);
    return {
      ...(canSend ? { onReply: () => handlers.reply(message) } : {}),
      ...(canSend && !message.importedBy ? { onEdit: () => handlers.edit(message) } : {}),
      ...(canForwardMessage(message) ? { onForward: () => handlers.forward(message) } : {}),
      onReact: (_msg, emoji) => handlers.react(message, emoji),
      onToggleStar: () => handlers.toggleStar(message),
      onReport: () => handlers.report(message),
      onDelete: (_msg, forEveryone) => handlers.remove(message, forEveryone),
      onRetry: () => handlers.retry(message),
      onDiscard: () => handlers.discard(message),
      onPressReply: (reply) => handlers.goToMessage(reply.messageId),
      extraActions: () => [
        ...(canPin ? [{ icon: Pin, label: isPinned ? 'Unpin' : 'Pin', onPress: () => handlers.togglePin(message) }] : []),
        ...(isOwn ? [{ icon: 'eye', label: 'Read by', onPress: () => handlers.showReaders(message) }] : []),
        ...(task ? [] : [{ icon: 'check-square', label: 'Make a task', onPress: () => handlers.makeTask(message) }]),
        ...(canClosePoll ? [{ icon: 'stop-circle', label: 'Close poll', onPress: () => handlers.closePoll(message) }] : []),
      ],
      ...(poll || task ? {
        renderContent: (_msg, _isOwn, onLongPress) => (poll ? (
          <PollContent poll={poll} viewerId={viewerId} isOwn={isOwn} isPending={message.localState !== undefined} onVote={(optionIds) => handlers.vote(message, optionIds)} onShowVotes={() => handlers.showVotes(message)} onLongPress={onLongPress} />
        ) : task ? <TaskLinkContent task={task} isOwn={isOwn} onLongPress={onLongPress} /> : null),
      } : {}),
      ...(mentionNames.length > 0 || message.mentionsAll ? {
        renderText: (_msg, text) => splitMentions(text, mentionNames, message.mentionsAll === true).map((part, index) => (
          part.isMention ? <Text key={index} style={{ fontWeight: '800', color: isOwn ? '#ffffff' : accentText }}>{part.text}</Text> : part.text
        )),
      } : {}),
    };
  }, [accentText, canPin, canSend, handlers, isAdmin, isOwn, isPinned, message, people, viewerId]);

  return (
    <View style={{ paddingTop: isFirstOfRun ? 8 : 0 }}>
      <MessageBubble
        {...actions}
        msg={toBubbleMessage(message, chatId)}
        currentUserId={viewerId}
        senderName={senderName}
        senderImage={sender?.image || message.senderImage}
        showSenderName={isFirstOfRun}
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
    </View>
  );
});

export default ConversationMessageRow;
