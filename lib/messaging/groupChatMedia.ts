import { toBubbleMessage, type GroupBubbleMessage } from '@/lib/messaging/groupChatBubble';
import { isGroupMessageVisible, type GroupTimelineMessage } from '@/lib/messaging/groupTimeline';

const LINK = /https?:\/\//i;

/** Messages with a photo, video, file or link, in the shape ChatMediaPanel reads. */
export function toGroupMediaMessages(messages: readonly GroupTimelineMessage[], chatId: string, viewerId: string, clearedAt: number): GroupBubbleMessage[] {
  return messages
    .filter((message) => (message.attachment || LINK.test(message.message)) && message.type !== 'system' && !message.isDeletedForEveryone && isGroupMessageVisible(message, viewerId, clearedAt))
    .map((message) => toBubbleMessage(message, chatId));
}
