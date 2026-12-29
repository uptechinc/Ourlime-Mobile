import { useCallback, useMemo, useState } from 'react';
import { toGroupMediaMessages } from '@/lib/messaging/groupChatMedia';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import type { GroupBubbleMessage } from '@/lib/messaging/groupChatBubble';
import { groupChatErrorMessage } from '@/lib/services/GroupChatService';
import { groupChatMessageService } from '@/lib/services/GroupChatMessageService';

/** Messages read for the media panel: the newest 50 and up to six pages of 30 before them. */
const PAGES = 6;

/** load answers with what went wrong, or null; the messages found so far stay. */
type GroupChatMedia = { messages: GroupBubbleMessage[]; isLoading: boolean; load: () => Promise<string | null> };

/** The latest messages with something to show in "Media, links and files". Loaded on request; the saved ones come first. */
export function useGroupChatMedia(chatId: string, viewerId: string, clearedAt: number): GroupChatMedia {
  const [found, setFound] = useState<GroupTimelineMessage[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const messages = useMemo(() => toGroupMediaMessages(found, chatId, viewerId, clearedAt), [chatId, clearedAt, found, viewerId]);

  const load = useCallback(async (): Promise<string | null> => {
    let problem: string | null = null;
    setIsLoading(true);
    try {
      let range = await groupChatMessageService.loadLatest(chatId, clearedAt);
      let all = range.messages;
      setFound(all);
      for (let page = 0; page < PAGES && range.hasMore && range.cursor; page += 1) {
        range = await groupChatMessageService.loadOlder(chatId, clearedAt, range.cursor);
        all = [...range.messages, ...all];
        setFound(all);
      }
    } catch (error: unknown) {
      const cached = await groupChatMessageService.getCachedLatest(chatId, clearedAt).catch(() => null);
      setFound((current) => (current.length > 0 ? current : cached?.messages ?? current));
      problem = groupChatErrorMessage(error, 'Could not load all media.');
    }
    setIsLoading(false);
    return problem;
  }, [chatId, clearedAt]);

  return { messages, isLoading, load };
}
