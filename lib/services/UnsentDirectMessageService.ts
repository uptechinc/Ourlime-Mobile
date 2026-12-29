import type { FullMessage, OutgoingContent } from '@/lib/messaging/MessagingService';
import { reviveUnsentDirect } from '@/lib/messaging/unsentDirectMessages';
import { localCacheService } from './LocalCacheService';
import { UnsentMessageStore } from './UnsentMessageStore';

/** 1:1 messages that are not sent yet. */
export const unsentDirectMessageService = new UnsentMessageStore<FullMessage, OutgoingContent>({ namespace: 'directChatUnsent', cache: localCacheService, revive: reviveUnsentDirect });
