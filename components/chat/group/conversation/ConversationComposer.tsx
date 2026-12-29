import { useMemo } from 'react';
import ChatComposer from '@/components/chat/ChatComposer';
import type { ChatAttachOption } from '@/components/chat/ChatAttachSheet';
import { describeGroupMessage, firstNameOf } from '@/components/chat/group/conversation/conversationRules';
import type { ConversationPeople } from '@/components/chat/group/conversation/conversationTypes';
import { isMentionFinished, matchMembers } from '@/components/chat/group/conversation/mentionRules';
import AlbumPreviewSheet from '@/components/chat/group/conversation/AlbumPreviewSheet';
import { useConversationComposer } from '@/components/chat/group/conversation/useConversationComposer';
import MentionSuggestionList from '@/components/ui/MentionSuggestionList';
import type { GroupChatSender } from '@/lib/hooks/useGroupChatSender';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import type { MentionCandidate } from '@/lib/services/MentionService';
import type { GroupChatMember } from '@/lib/types/groupChat';

type ConversationComposerProps = {
  chatId: string;
  userId: string;
  chatName: string;
  members: readonly GroupChatMember[];
  people: ConversationPeople;
  sender: GroupChatSender;
  canSend: boolean;
  canMentionAll: boolean;
  isAnnouncements: boolean;
  notifyTyping: (text: string) => void;
  stopTyping: () => void;
  replyTo: GroupTimelineMessage | null;
  onClearReply: () => void;
  editing: GroupTimelineMessage | null;
  onClearEdit: () => void;
  onSaveEdit: (message: GroupTimelineMessage, text: string) => Promise<boolean>;
  onNewPoll: () => void;
  onNewTask: () => void;
  onNewEvent: () => void;
  onShareLocation: () => void;
  onShareContact: () => void;
};

const EVERYONE: MentionCandidate = { id: '', firstName: 'Everyone in this group', lastName: '', userName: 'all' };

/** The message box of a community chat, with the @name list above it. It keeps its own typing state. */
export default function ConversationComposer({
  chatId, userId, chatName, members, people, sender, canSend, canMentionAll, isAnnouncements, notifyTyping, stopTyping, replyTo, onClearReply, editing, onClearEdit, onSaveEdit, onNewPoll, onNewTask, onNewEvent, onShareLocation, onShareContact,
}: ConversationComposerProps) {
  const { mention, attachment, media, handleSendAlbum, isSending, handleChangeText, handleSend, handleSendVoiceNote, handleStickerSelect } = useConversationComposer({
    chatId, userId, sender, canMentionAll, notifyTyping, stopTyping, replyTo, onClearReply, editing, onClearEdit, onSaveEdit,
  });
  const { query, pickMention } = mention;

  const suggestions = useMemo((): MentionCandidate[] => {
    if (!query || isMentionFinished(query, [...members.map((member) => member.name), 'all'])) return [];
    const found = matchMembers(members, query.query, userId).map((member) => ({ id: member.userId, firstName: member.name, lastName: '', userName: member.userName, profileImage: member.profileImage }));
    return canMentionAll && 'all'.startsWith(query.query.toLowerCase()) ? [EVERYONE, ...found] : found;
  }, [canMentionAll, members, query, userId]);

  const attachOptions: ChatAttachOption[] = [
    { key: 'camera', icon: 'camera', label: 'Camera', description: 'Take a photo now', color: '#0e7490', background: '#cffafe', onPress: () => void media.takePhoto() },
    { key: 'media', icon: 'image', label: 'Photos and videos', description: 'Up to 30 at once', color: '#047857', background: '#dcfce7', onPress: () => void media.pickMedia() },
    { key: 'document', icon: 'file-text', label: 'Document', description: 'Share a PDF, Word or other file', color: '#1d4ed8', background: '#eff6ff', onPress: () => void attachment.pickDocument() },
    { key: 'audio', icon: 'music', label: 'Audio', description: 'Share a sound file', color: '#be123c', background: '#ffe4e6', onPress: () => void media.pickAudio() },
    { key: 'contact', icon: 'user', label: 'Contact', description: 'Share somebody\'s Ourlime profile', color: '#475569', background: '#e2e8f0', onPress: onShareContact },
    { key: 'location', icon: 'map-pin', label: 'Location', description: 'Where you are now, or a place', color: '#15803d', background: '#dcfce7', onPress: onShareLocation },
    { key: 'event', icon: 'calendar', label: 'Event', description: 'Plan something and see who is coming', accessibilityLabel: 'New event', color: '#a21caf', background: '#fae8ff', onPress: onNewEvent },
    { key: 'poll', icon: 'bar-chart-2', label: 'Poll', description: 'Ask a question and let people vote', accessibilityLabel: 'New poll', color: '#d97706', background: '#fef3c7', onPress: onNewPoll },
    { key: 'task', icon: 'check-square', label: 'Task', description: 'Add a task to a project and share it here', accessibilityLabel: 'New task', color: '#7c3aed', background: '#ede9fe', onPress: onNewTask },
  ];

  return (
    <>
    <ChatComposer
      hasOwnMediaOptions
      draft={mention.draft}
      placeholder={`Message ${chatName}`}
      disabledReason={canSend ? null : isAnnouncements ? 'Only admins post here. You can reply below a post.' : 'Only admins can write here'}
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
    {media.isPreparingAlbum || media.album.length > 0 ? (
      <AlbumPreviewSheet files={media.album} isPreparing={media.isPreparingAlbum} startCaption={mention.read().text} onRemove={media.removeFromAlbum} onSend={(caption) => void handleSendAlbum(caption)} onClose={media.clearAlbum} />
    ) : null}
    </>
  );
}
