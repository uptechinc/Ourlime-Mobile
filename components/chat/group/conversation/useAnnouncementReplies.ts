import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner-native';
import { groupChatLiveService } from '@/lib/services/GroupChatLiveService';
import { groupChatErrorMessage, groupChatService } from '@/lib/services/GroupChatService';
import type { GroupAnnouncementReply } from '@/lib/types/groupChat';

type AnnouncementReplies = {
  replies: GroupAnnouncementReply[];
  isLoading: boolean;
  errorMessage: string | null;
  isSending: boolean;
  /** Answers whether it was sent, so the text can stay in the box when it was not. */
  send: (text: string) => Promise<boolean>;
  remove: (replyId: string) => Promise<void>;
  reload: () => void;
};

/** The replies to one announcement, live. */
export function useAnnouncementReplies(chatId: string, messageId: string): AnnouncementReplies {
  const [replies, setReplies] = useState<GroupAnnouncementReply[] | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  /** The same id while the same text is tried again, so it can't arrive twice. */
  const waitingRef = useRef<{ text: string; id: string } | null>(null);

  useEffect(() => groupChatLiveService.subscribeAnnouncementReplies(chatId, messageId, (loaded) => {
    setReplies(loaded);
    setErrorMessage(null);
  }, (error) => {
    console.error('[useAnnouncementReplies] Error:', error);
    setErrorMessage('Could not load the replies.');
  }), [attempt, chatId, messageId]);

  const send = useCallback(async (text: string): Promise<boolean> => {
    const waiting = waitingRef.current?.text === text ? waitingRef.current : { text, id: groupChatService.newId() };
    waitingRef.current = waiting;
    setIsSending(true);
    try {
      await groupChatService.call<'reply_announcement'>({ action: 'reply_announcement', chatId, messageId, replyId: waiting.id, message: text });
      waitingRef.current = null;
      return true;
    } catch (error: unknown) {
      console.error('[useAnnouncementReplies.send] Error:', error);
      toast.error(groupChatErrorMessage(error, 'Your reply was not sent. Try again.'));
      return false;
    } finally {
      setIsSending(false);
    }
  }, [chatId, messageId]);

  const remove = useCallback(async (replyId: string): Promise<void> => {
    try {
      await groupChatService.call<'delete_announcement_reply'>({ action: 'delete_announcement_reply', chatId, messageId, replyId });
    } catch (error: unknown) {
      console.error('[useAnnouncementReplies.remove] Error:', error);
      toast.error(groupChatErrorMessage(error, 'The reply could not be deleted.'));
    }
  }, [chatId, messageId]);

  return useMemo(() => ({
    replies: replies ?? [], isLoading: replies === null && errorMessage === null, errorMessage, isSending, send, remove,
    reload: () => { setErrorMessage(null); setAttempt((count) => count + 1); },
  }), [errorMessage, isSending, remove, replies, send]);
}
