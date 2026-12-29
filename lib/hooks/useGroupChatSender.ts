import { useMemo } from 'react';
import { useChatSender, type ChatOutbox, type ChatSender, type ChatSendTarget } from '@/lib/hooks/useChatSender';
import { pendingGroupMessage, type GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import type { VoiceNoteData } from '@/lib/messaging/MessagingService';
import { groupChatService } from '@/lib/services/GroupChatService';
import type { GroupMessageDraft } from '@/lib/types/groupChat';

/** What to send. `voiceNoteData` is filled in by the upload; for a voice note, send { message: '' } with its local file. */
export type GroupOutgoingContent = GroupMessageDraft & { voiceNoteData?: VoiceNoteData };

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

function toDraft({ voiceNoteData, ...draft }: GroupOutgoingContent): GroupMessageDraft {
  return voiceNoteData ? { ...draft, voiceNote: { audioUrl: voiceNoteData.audioUrl, audioDuration: voiceNoteData.audioDuration } } : draft;
}

/** Sending in a community chat: shown at once, saved under the id made here, "Not sent. Tap to retry" when it fails. */
export function useGroupChatSender({ chatId, author, addMessage, removeMessage, newestLoadedTime, outbox }: GroupChatSenderOptions): ChatSender<GroupTimelineMessage, GroupOutgoingContent> {
  const { userId, name, profileImage } = author;
  const target = useMemo((): ChatSendTarget<GroupTimelineMessage, GroupOutgoingContent> => {
    // The server sets the real time. Until then it goes last, also when this phone's clock is behind.
    const nextTime = (): number => Math.max(Date.now(), newestLoadedTime() + 1);
    return {
      senderId: userId,
      createPending: (content) => pendingGroupMessage(groupChatService.newId(), nextTime(), { userId, name, profileImage }, toDraft(content)),
      renew: (message) => ({ ...message, timestamp: nextTime(), localState: 'pending' }),
      save: async (pending, content) => {
        const { timestamp } = await groupChatService.send(chatId, pending.id, toDraft(content));
        const { localState: _localState, ...saved } = pending;
        return { ...saved, timestamp, isLocalCopy: true };
      },
    };
  }, [chatId, name, newestLoadedTime, profileImage, userId]);
  return useChatSender({ target, addMessage, removeMessage, outbox });
}
