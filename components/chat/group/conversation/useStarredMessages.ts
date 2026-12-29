import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner-native';
import { messagingService } from '@/lib/messaging/MessagingService';
import { withCleanup } from '@/lib/utils/withCleanup';

const NO_STARS: ReadonlySet<string> = new Set();

/** This person's starred messages in one chat, saved where the website keeps them. */
export function useStarredMessages(userId: string, chatId: string): { starredIds: ReadonlySet<string>; isLoading: boolean; toggleStar: (messageId: string) => void } {
  const [starredIds, setStarredIds] = useState<ReadonlySet<string>>(NO_STARS);
  const [isLoading, setIsLoading] = useState(true);
  const starredRef = useRef(starredIds);
  useEffect(() => { starredRef.current = starredIds; }, [starredIds]);

  useEffect(() => {
    let isCurrent = true;
    withCleanup(messagingService.getStarredMessageIds(userId, chatId).then((ids) => { if (isCurrent) setStarredIds(ids); }, (error: unknown) => {
      console.warn('[useStarredMessages.load] Error:', error instanceof Error ? error.message : 'unavailable');
    }), () => { if (isCurrent) setIsLoading(false); });
    return () => { isCurrent = false; };
  }, [chatId, userId]);

  const toggleStar = useCallback((messageId: string): void => {
    const isStarred = !starredRef.current.has(messageId);
    const show = (on: boolean): void => setStarredIds((current) => {
      const next = new Set(current);
      if (on) next.add(messageId);
      else next.delete(messageId);
      return next;
    });
    show(isStarred);
    messagingService.setMessageStarred(userId, chatId, messageId, isStarred).catch((error: unknown) => {
      console.error('[useStarredMessages.toggleStar] Error:', error);
      show(!isStarred);
      toast.error(isStarred ? 'The message could not be starred.' : 'The star could not be removed.');
    });
  }, [chatId, userId]);

  return { starredIds, isLoading, toggleStar };
}
