import type { GroupOutgoingContent } from '@/lib/hooks/useGroupChatSender';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { localCacheService } from './LocalCacheService';
import { UnsentMessageStore } from './UnsentMessageStore';

/** Community chat messages that are not sent yet. */
export const unsentGroupMessageService = new UnsentMessageStore<GroupTimelineMessage, GroupOutgoingContent>({ namespace: 'groupChatUnsent', cache: localCacheService });
