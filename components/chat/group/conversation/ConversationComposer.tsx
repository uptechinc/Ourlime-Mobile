import { useMemo } from 'react';
import ChatComposer from '@/components/chat/ChatComposer';
import type { ChatAttachOption } from '@/components/chat/ChatAttachSheet';
import { describeGroupMessage, firstNameOf } from '@/components/chat/group/conversation/conversationRules';
import type { ConversationPeople } from '@/components/chat/group/conversation/conversationTypes';
import { isMentionFinished, matchMembers } from '@/components/chat/group/conversation/mentionRules';
import { useConversationComposer, type ConversationSender } from '@/components/chat/group/conversation/useConversationComposer';
import MentionSuggestionList from '@/components/ui/MentionSuggestionList';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import type { MentionCandidate } from '@/lib/services/MentionService';
import type { GroupChatMember } from '@/lib/types/groupChat';

type ConversationComposerProps = {
  chatId: string;
  userId: string;
  chatName: string;
  members: readonly GroupChatMember[];
  people: ConversationPeople;
  sender: ConversationSender;
  canSend: boolean;
  canMentionAll: boolean;
  notifyTyping: (text: string) => void;
  stopTyping: () => void;
  replyTo: GroupTimelineMessage | null;
  onClearReply: () => void;
  editing: GroupTimelineMessage | null;
  onClearEdit: () => void;
  onSaveEdit: (message: GroupTimelineMessage, text: string) => Promise<boolean>;
  onNewPoll: () => void;
  onNewTask: () => void;
};

const EVERYONE: MentionCandidate = { id: '', firstName: 'Everyone in this group', lastName: '', userName: 'all' };

/** The message box of a community chat, with the @name list above it. It keeps its own typing state. */
export default function ConversationComposer({
  chatId, userId, chatName, members, people, sender, canSend, canMentionAll, notifyTyping, stopTyping, replyTo, onClearReply, editing, onClearEdit, onSaveEdit, onNewPoll, onNewTask,
}: ConversationComposerProps) {
  const { mention, attachment, isSending, handleChangeText, handleSend, handleSendVoiceNote, handleStickerSelect } = useConversationComposer({
    chatId, userId, sender, canMentionAll, notifyTyping, stopTyping, replyTo, onClearReply, editing, onClearEdit, onSaveEdit,
  });
  const { query, pickMention } = mention;

  const suggestions = useMemo((): MentionCandidate[] => {
    if (!query || isMentionFinished(query, [...members.map((member) => member.name), 'all'])) return [];
    const found = matchMembers(members, query.query, userId).map((member) => ({ id: member.userId, firstName: member.name, lastName: '', userName: member.userName, profileImage: member.profileImage }));
    return canMentionAll && 'all'.startsWith(query.query.toLowerCase()) ? [EVERYONE, ...found] : found;
  }, [canMentionAll, members, query, userId]);

  const attachOptions: ChatAttachOption[] = [
    { key: 'poll', icon: 'bar-chart-2', label: 'Poll', description: 'Ask a question and let people vote', accessibilityLabel: 'New poll', color: '#d97706', background: '#fef3c7', onPress: onNewPoll },
    { key: 'task', icon: 'check-square', label: 'Task', description: 'Add a task to a project and share it here', accessibilityLabel: 'New task', color: '#7c3aed', background: '#ede9fe', onPress: onNewTask },
  ];

  return (
    <ChatComposer
      draft={mention.draft}
      placeholder={`Message ${chatName}`}
      disabledReason={canSend ? null : 'Only admins can write here'}
      disabledTone="neutral"
      attachment={attachment}
      uploadProgress={sender.uploadProgress}
      voiceNoteUpload={sender.voiceNoteUpload}
      onCancelUpload={sender.cancelUpload}
      isSending={isSending}
      replyTo={replyTo ? { name: replyTo.senderId === userId ? 'yourself' : firstNameOf(people.get(replyTo.senderId)?.name || replyTo.senderName), preview: describeGroupMessage(replyTo) } : null}
      onCancelReply={onClearReply}
      editingText={editing?.message ?? null}
      onCancelEdit={onClearEdit}
      onChangeText={handleChangeText}
      onSelectionChange={mention.handleSelectionChange}
      onSend={() => void handleSend()}
      onSendVoiceNote={(uri, seconds) => void handleSendVoiceNote(uri, seconds)}
      onStickerSelect={(sticker) => void handleStickerSelect(sticker)}
      attachOptions={attachOptions}
      accessory={suggestions.length > 0 ? <MentionSuggestionList suggestions={suggestions} onSelect={(person) => (person === EVERYONE ? pickMention('all') : pickMention(person.firstName, person.id))} /> : undefined}
    />
  );
}
