import { useEffect, useMemo } from 'react';
import type { ChatOutbox } from '@/lib/hooks/useChatSender';
import { useUnsentMessages } from '@/lib/hooks/useUnsentMessages';
import type { FullMessage, OutgoingContent } from '@/lib/messaging/MessagingService';
import { arrivedDirectIds, withUnsentDirect } from '@/lib/messaging/unsentDirectMessages';
import { unsentDirectMessageService } from '@/lib/services/UnsentDirectMessageService';

type UnsentDirectOptions = {
  chatId: string;
  userId: string;
  /** The loaded messages, oldest first. */
  loaded: FullMessage[];
  isLive: boolean;
  hasOlder: boolean;
};

/** The loaded messages of a 1:1 chat together with the ones this person could not send, also from an earlier visit. */
export function useUnsentDirectMessages({ chatId, userId, loaded, isLive, hasOlder }: UnsentDirectOptions): { messages: FullMessage[]; outbox: ChatOutbox<FullMessage, OutgoingContent> } {
  const { unsent, outbox } = useUnsentMessages(unsentDirectMessageService, userId, chatId);
  useEffect(() => {
    const arrived = arrivedDirectIds(unsent, loaded);
    if (arrived.length > 0) unsentDirectMessageService.drop(userId, chatId, arrived);
  }, [chatId, loaded, unsent, userId]);
  const messages = useMemo(() => (isLive ? withUnsentDirect(loaded, unsent, hasOlder) : loaded), [hasOlder, isLive, loaded, unsent]);
  return { messages, outbox };
}
