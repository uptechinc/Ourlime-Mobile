import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { toast } from 'sonner-native';
import type { TimelineHandle } from '@/components/chat/group/conversation/ConversationTimeline';
import { groupChatErrorMessage } from '@/lib/services/GroupChatService';

const HIGHLIGHT_MS = 2500;

type MessageJump = {
  timelineRef: RefObject<TimelineHandle | null>;
  /** The message to mark for a moment. */
  highlightedId: string | null;
  goToMessage: (messageId: string) => Promise<void>;
};

/** Going to one message: scrolls to it, or loads the messages around it when it is not on this phone yet. */
export function useMessageJump(jumpToMessage: (messageId: string) => Promise<string | null>): MessageJump {
  const timelineRef = useRef<TimelineHandle | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  useEffect(() => {
    if (!highlightedId) return;
    const timer = setTimeout(() => setHighlightedId(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [highlightedId]);

  const goToMessage = useCallback(async (messageId: string): Promise<void> => {
    if (timelineRef.current?.scrollToMessage(messageId)) {
      setHighlightedId(messageId);
      return;
    }
    try {
      const targetId = await jumpToMessage(messageId);
      if (targetId) setHighlightedId(targetId);
      else toast('That message is no longer available.');
    } catch (error: unknown) {
      console.error('[useMessageJump.goToMessage] Error:', error);
      toast.error(groupChatErrorMessage(error, 'The message could not be loaded.'));
    }
  }, [jumpToMessage]);

  return { timelineRef, highlightedId, goToMessage };
}
