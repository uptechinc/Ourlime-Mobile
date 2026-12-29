import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner-native';
import { chatAsText, exportFileName } from '@/lib/chat/groupChatExport';
import { isGroupMessageVisible, type GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { groupChatMessageService } from '@/lib/services/GroupChatMessageService';
import { groupChatErrorMessage } from '@/lib/services/GroupChatService';
import { textFileShareService } from '@/lib/services/TextFileShareService';

/** The whole text is held in memory and read 30 messages at a time, so a very long chat is cut off at its newest part. */
const MAX_MESSAGES = 10_000;

type GroupChatExport = {
  /** How many messages were read so far, or null when nothing is being exported. */
  readCount: number | null;
  exportChat: () => Promise<void>;
};

/** Reads the chat this person can see, up to its newest 10,000 messages, and hands it to another app as a text file. */
export function useGroupChatExport(chatId: string, viewerId: string, name: string, clearedAt: number): GroupChatExport {
  const [readCount, setReadCount] = useState<number | null>(null);
  const isStoppedRef = useRef(false);
  useEffect(() => { isStoppedRef.current = false; return () => { isStoppedRef.current = true; }; }, []);

  const exportChat = async (): Promise<void> => {
    if (readCount !== null) return;
    setReadCount(0);
    try {
      let page = await groupChatMessageService.loadLatest(chatId, clearedAt);
      const pages: GroupTimelineMessage[][] = [page.messages];
      let total = page.messages.length;
      while (page.hasMore && page.cursor && total < MAX_MESSAGES && !isStoppedRef.current) {
        setReadCount(total);
        page = await groupChatMessageService.loadOlder(chatId, clearedAt, page.cursor);
        pages.push(page.messages);
        total += page.messages.length;
      }
      if (isStoppedRef.current) return;
      if (page.hasMore) toast(`Only the newest ${total.toLocaleString()} messages are in the file.`);
      const messages = pages.reverse().flat().filter((message) => isGroupMessageVisible(message, viewerId, clearedAt));
      // The mark at the start tells Windows programs that the file is UTF-8.
      await textFileShareService.share(exportFileName(name), `\ufeff${chatAsText(name, messages, Date.now())}`, 'text/plain');
    } catch (error: unknown) {
      console.error('[useGroupChatExport] Error:', error);
      if (!isStoppedRef.current) toast.error(groupChatErrorMessage(error, 'The chat was not exported. Try again.'));
    } finally {
      if (!isStoppedRef.current) setReadCount(null);
    }
  };
  return { readCount, exportChat };
}
