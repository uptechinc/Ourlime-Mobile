import { useCallback, useMemo } from 'react';
import { contactText } from '@/lib/chat/groupMessageFeatures';
import { useChatSender, type ChatLocalFile, type ChatOutbox, type ChatSender, type ChatSendTarget } from '@/lib/hooks/useChatSender';
import { stopAlbum } from '@/lib/messaging/albumQueue';
import { pendingGroupMessage, type GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { ChatUploadCancelledError, type VoiceNoteData } from '@/lib/messaging/MessagingService';
import type { PreparedChatFile } from '@/lib/messaging/prepareChatFile';
import { groupChatService } from '@/lib/services/GroupChatService';
import type { GroupContact, GroupMessageDraft } from '@/lib/types/groupChat';

/** What to send. `voiceNoteData` is filled in by the upload; for a voice note, send { message: '' } with its local file. */
export type GroupOutgoingContent = GroupMessageDraft & {
  voiceNoteData?: VoiceNoteData;
  /** The shared person as picked, for the card until the server has filled in the name. */
  contactCard?: GroupContact;
};

type GroupChatSenderOptions = {
  chatId: string;
  /** The signed-in person as the chat shows them (their own member record). */
  author: { userId: string; name: string; profileImage: string };
  /** From useGroupChatMessages. */
  addMessage: (message: GroupTimelineMessage) => void;
  removeMessage: (messageId: string) => void;
  newestLoadedTime: () => number;
  /** From useUnsentGroupMessages. */
  outbox: ChatOutbox<GroupTimelineMessage, GroupOutgoingContent>;
};

function toDraft({ voiceNoteData, contactCard: _contactCard, ...draft }: GroupOutgoingContent): GroupMessageDraft {
  return voiceNoteData ? { ...draft, voiceNote: { audioUrl: voiceNoteData.audioUrl, audioDuration: voiceNoteData.audioDuration } } : draft;
}

export type GroupChatSender = ChatSender<GroupTimelineMessage, GroupOutgoingContent> & {
  /**
   * Photos and videos as one album: all on screen at once, then uploaded and saved one after the other. `first` (the caption,
   * a reply) goes with the first one. Rejects when some were not sent; those stay with "Not sent. Tap to retry". Cancelling
   * the upload takes the ones that were not sent off the screen.
   */
  sendAlbum: (files: readonly PreparedChatFile[], first: GroupOutgoingContent) => Promise<void>;
};

/** Sending in a community chat: shown at once, saved under the id made here, "Not sent. Tap to retry" when it fails. */
export function useGroupChatSender({ chatId, author, addMessage, removeMessage, newestLoadedTime, outbox }: GroupChatSenderOptions): GroupChatSender {
  const { userId, name, profileImage } = author;
  const target = useMemo((): ChatSendTarget<GroupTimelineMessage, GroupOutgoingContent> => {
    // The server sets the real time. Until then it goes last, also when this phone's clock is behind.
    const nextTime = (): number => Math.max(Date.now(), newestLoadedTime() + 1);
    return {
      senderId: userId,
      createPending: (content) => {
        const pending = pendingGroupMessage(groupChatService.newId(), nextTime(), { userId, name, profileImage }, toDraft(content));
        return content.contactCard ? { ...pending, contact: content.contactCard, message: contactText(content.contactCard) } : pending;
      },
      renew: (message) => ({ ...message, timestamp: nextTime(), localState: 'pending' }),
      save: async (pending, content) => {
        const { timestamp } = await groupChatService.send(chatId, pending.id, toDraft(content));
        const { localState: _localState, ...saved } = pending;
        return { ...saved, timestamp, isLocalCopy: true };
      },
    };
  }, [chatId, name, newestLoadedTime, profileImage, userId]);
  const sender = useChatSender({ target, addMessage, removeMessage, outbox });
  const { send, discard } = sender;

  const sendAlbum = useCallback(async (files: readonly PreparedChatFile[], first: GroupOutgoingContent): Promise<void> => {
    const albumId = groupChatService.newId();
    let waiting = files.map((file, index) => {
      const content: GroupOutgoingContent = { ...(index === 0 ? first : { message: '' }), albumId };
      const localFile: ChatLocalFile = { kind: 'attachment', uri: file.uri, fileName: file.fileName, mimeType: file.mimeType };
      const pending = target.createPending({ ...content, attachment: { url: file.uri, fileName: file.fileName, fileType: file.mimeType, fileSize: file.sizeBytes } });
      return { content, localFile, pending };
    });
    /** After everything that is on screen now, in the order they were chosen. */
    const showWaiting = (): void => {
      const start = Math.max(Date.now(), newestLoadedTime() + 1);
      waiting = waiting.map((item, index) => ({ ...item, pending: { ...item.pending, timestamp: start + index } }));
      waiting.forEach(({ pending, content, localFile }) => {
        outbox.keep(pending, content, localFile);
        addMessage(pending);
      });
    };
    showWaiting();
    let failure: unknown = null;
    while (waiting.length > 0) {
      const [{ content, localFile, pending }, ...rest] = waiting;
      waiting = rest;
      try {
        await send(content, { localFile, pending });
        showWaiting();
      } catch (error: unknown) {
        failure = error;
        if (!(error instanceof ChatUploadCancelledError)) continue;
        stopAlbum(rest, error.isKept, outbox, discard);
        break;
      }
    }
    if (failure) throw failure;
  }, [addMessage, discard, newestLoadedTime, outbox, send, target]);

  return { ...sender, sendAlbum };
}
