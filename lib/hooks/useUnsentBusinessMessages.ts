import { useEffect, useMemo } from 'react';
import type { BusinessConversation } from '@/lib/hooks/useBusinessChat';
import type { ChatOutbox } from '@/lib/hooks/useChatSender';
import { useUnsentMessages } from '@/lib/hooks/useUnsentMessages';
import type { FullMessage } from '@/lib/messaging/MessagingService';
import { arrivedDirectIds, withUnsentDirect } from '@/lib/messaging/unsentDirectMessages';
import { unsentBusinessMessageService, type BusinessOutgoing } from '@/lib/services/UnsentBusinessMessageService';

/** A business chat's messages together with the ones this member could not send, also from an earlier visit. `chatId` is the chat both members share. */
export function useUnsentBusinessMessages(chatId: string, userId: string, { messages: loaded, isLoading, hasError, hasOlder }: BusinessConversation): { messages: FullMessage[]; outbox: ChatOutbox<FullMessage, BusinessOutgoing> } {
  const { unsent, outbox } = useUnsentMessages(unsentBusinessMessageService, userId, chatId);
  useEffect(() => {
    const arrived = arrivedDirectIds(unsent, loaded);
    if (arrived.length > 0) unsentBusinessMessageService.drop(userId, chatId, arrived);
  }, [chatId, loaded, unsent, userId]);
  const isReady = !isLoading && !(hasError && loaded.length === 0);
  const messages = useMemo(() => (isReady ? withUnsentDirect(loaded, unsent, hasOlder) : loaded), [hasOlder, isReady, loaded, unsent]);
  return { messages, outbox };
}
