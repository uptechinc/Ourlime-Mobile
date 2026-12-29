import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner-native';
import { replyReferenceTo } from '@/components/chat/group/conversation/conversationRules';
import type { SavedDraft } from '@/components/chat/group/conversation/conversationDrafts';
import { collectMentions, mentionsEveryone } from '@/components/chat/group/conversation/mentionRules';
import { useMentionDraft, type MentionDraft } from '@/components/chat/group/conversation/useMentionDraft';
import { useChatAttachment, type ChatAttachmentPicker } from '@/lib/hooks/useChatAttachment';
import type { ChatSender } from '@/lib/hooks/useChatSender';
import type { GroupOutgoingContent } from '@/lib/hooks/useGroupChatSender';
import { describeChatBusy, notifyBusy } from '@/lib/messaging/chatBusy';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { ChatUploadCancelledError } from '@/lib/messaging/MessagingService';
import { groupChatErrorMessage } from '@/lib/services/GroupChatService';
import { interactionFeedbackService } from '@/lib/services/InteractionFeedbackService';
import { GROUP_CHAT_LIMITS } from '@/lib/types/groupChat';
import type { Sticker } from '@/lib/types/sticker';

const MAX_MENTIONS = 100;
const NO_DRAFT: SavedDraft = { text: '', mentions: [] };

export type ConversationSender = ChatSender<GroupTimelineMessage, GroupOutgoingContent>;

type ConversationComposerOptions = {
  chatId: string;
  userId: string;
  sender: ConversationSender;
  /** This person may use @all here. */
  canMentionAll: boolean;
  notifyTyping: (text: string) => void;
  stopTyping: () => void;
  replyTo: GroupTimelineMessage | null;
  onClearReply: () => void;
  editing: GroupTimelineMessage | null;
  onClearEdit: () => void;
  /** Answers whether it was saved; it says why when it was not. */
  onSaveEdit: (message: GroupTimelineMessage, text: string) => Promise<boolean>;
};

type ConversationComposerState = {
  mention: MentionDraft;
  attachment: ChatAttachmentPicker;
  isSending: boolean;
  handleChangeText: (text: string) => void;
  handleSend: () => Promise<void>;
  handleSendVoiceNote: (uri: string, durationSeconds: number) => Promise<void>;
  handleStickerSelect: (sticker: Sticker) => Promise<void>;
};

/** Writing in a community chat: text with @names, one file, voice notes, stickers, replies and edits. */
export function useConversationComposer({
  chatId, userId, sender, canMentionAll, notifyTyping, stopTyping, replyTo, onClearReply, editing, onClearEdit, onSaveEdit,
}: ConversationComposerOptions): ConversationComposerState {
  const attachment = useChatAttachment(useCallback((title: string, message: string) => { toast.error(title, { description: message }); }, []));
  const [isSending, setIsSending] = useState(false);
  const mention = useMentionDraft(userId, chatId, editing !== null);
  const { read, write } = mention;

  // While a sent message is edited, what was being typed waits and comes back after.
  const waitingDraftRef = useRef<SavedDraft | null>(null);
  useEffect(() => {
    if (editing) {
      waitingDraftRef.current ??= read();
      write({ text: editing.message, mentions: [] });
    } else if (waitingDraftRef.current) {
      write(waitingDraftRef.current);
      waitingDraftRef.current = null;
    }
  }, [editing, read, write]);

  const busyMessage = describeChatBusy({ uploadProgress: sender.uploadProgress, voiceNoteUpload: sender.voiceNoteUpload, isPreparing: attachment.isPreparing, isSending });

  /** The message shown as answered, and the banner gone. */
  const takeReply = (): Pick<GroupOutgoingContent, 'replyTo'> => {
    if (!replyTo) return {};
    onClearReply();
    return { replyTo: replyReferenceTo(replyTo) };
  };

  const saveEdit = async (message: GroupTimelineMessage, text: string): Promise<void> => {
    if (!text || text === message.message.trim()) { onClearEdit(); return; }
    setIsSending(true);
    const isSaved = await onSaveEdit(message, text);
    setIsSending(false);
    // Not saved: the new text stays in the box to try again.
    if (isSaved) onClearEdit();
  };

  const handleSend = async (): Promise<void> => {
    if (busyMessage) { notifyBusy(busyMessage); return; }
    const typed = read();
    const text = typed.text.trim();
    if (text.length > GROUP_CHAT_LIMITS.messageLength) { toast.error(`Messages can have up to ${GROUP_CHAT_LIMITS.messageLength.toLocaleString()} characters.`); return; }
    if (editing) { await saveEdit(editing, text); return; }
    const { pending } = attachment;
    if (!text && !pending) return;
    const mentions = collectMentions(text, typed.mentions).slice(0, MAX_MENTIONS);
    const answered = replyTo;
    const content: GroupOutgoingContent = {
      message: text,
      ...takeReply(),
      ...(mentions.length > 0 ? { mentions } : {}),
      ...(canMentionAll && mentionsEveryone(text) ? { mentionsAll: true } : {}),
    };
    write(NO_DRAFT);
    stopTyping();
    // Only a file holds up the box; a message itself is on screen at once and saves behind it.
    if (pending) setIsSending(true);
    let isKept = false;
    try {
      await sender.send(content, pending ? {
        localFile: { kind: 'attachment', uri: pending.uri, fileName: pending.fileName, mimeType: pending.mimeType },
        preview: { ...content, attachment: { url: pending.uri, fileName: pending.fileName, fileType: pending.mimeType, fileSize: pending.sizeBytes } },
      } : {});
      void interactionFeedbackService.play('success');
    } catch (error: unknown) {
      if (error instanceof ChatUploadCancelledError) {
        isKept = true;
        if (!read().text.trim()) write(typed);
        toast(answered ? 'Upload cancelled. The reply was cleared.' : 'Upload cancelled');
        return;
      }
      console.error('[useConversationComposer.handleSend] Error:', error);
      toast.error(groupChatErrorMessage(error, 'Message not sent. Tap it to try again.'));
    } finally {
      if (pending) {
        if (!isKept) attachment.clear(pending.uri);
        setIsSending(false);
      }
    }
  };

  const handleSendVoiceNote = async (uri: string, durationSeconds: number): Promise<void> => {
    if (sender.voiceNoteUpload !== null) { notifyBusy('Your previous voice note is still sending…'); return; }
    const content: GroupOutgoingContent = { message: '', ...takeReply() };
    try {
      await sender.send(content, {
        localFile: { kind: 'voiceNote', uri, durationSeconds },
        preview: { ...content, voiceNote: { audioUrl: uri, audioDuration: Math.max(1, Math.round(durationSeconds)) } },
      });
      void interactionFeedbackService.play('success');
    } catch (error: unknown) {
      console.error('[useConversationComposer.handleSendVoiceNote] Error:', error);
      toast.error(groupChatErrorMessage(error, 'Voice note not sent. Tap it to try again.'));
    }
  };

  const handleStickerSelect = async (sticker: Sticker): Promise<void> => {
    if (busyMessage) { notifyBusy(busyMessage); return; }
    try {
      await sender.send({ message: '', ...takeReply(), sticker: { stickerId: sticker.id, stickerUrl: sticker.imageUrl, packId: sticker.packId, stickerWidth: sticker.width, stickerHeight: sticker.height } });
      void interactionFeedbackService.play('success');
    } catch (error: unknown) {
      console.error('[useConversationComposer.handleStickerSelect] Error:', error);
      toast.error(groupChatErrorMessage(error, 'Sticker not sent. Tap it to try again.'));
    }
  };

  const { handleChangeText: changeText } = mention;
  const isEditing = editing !== null;
  return {
    mention,
    attachment,
    isSending,
    handleChangeText: useCallback((text: string) => {
      changeText(text);
      if (!isEditing) notifyTyping(text);
    }, [changeText, isEditing, notifyTyping]),
    handleSend,
    handleSendVoiceNote,
    handleStickerSelect,
  };
}
