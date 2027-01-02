import type { BusinessProduct } from '@/lib/messaging/businessChats';
import type { FullMessage, OutgoingContent } from '@/lib/messaging/MessagingService';
import { reviveUnsentDirect } from '@/lib/messaging/unsentDirectMessages';
import { localCacheService } from './LocalCacheService';
import { UnsentMessageStore } from './UnsentMessageStore';

/** What a message to a buyer or seller says, with the listing it was written about. */
export type BusinessOutgoing = OutgoingContent & { product?: BusinessProduct };

/** Messages to buyers and sellers that are not sent yet. */
export const unsentBusinessMessageService = new UnsentMessageStore<FullMessage, BusinessOutgoing>({ namespace: 'businessChatUnsent', cache: localCacheService, revive: reviveUnsentDirect });
