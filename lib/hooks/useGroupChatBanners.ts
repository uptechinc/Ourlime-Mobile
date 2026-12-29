import { useEffect } from 'react';
import { communityPreview, toCommunityItem } from '@/lib/messaging/chatList';
import { groupChatResourceService } from '@/lib/services/GroupChatResourceService';
import { inAppNotificationService } from '@/lib/services/InAppNotificationService';
import { pushNotificationService } from '@/lib/services/PushNotificationService';
import { useGroupChatStore } from '@/lib/store/useGroupChatStore';
import type { GroupChatSummary } from '@/lib/types/groupChat';

type SeenRow = Pick<GroupChatSummary, 'unreadCount' | 'mentionCount' | 'lastActivityAt'>;

const seenRows = (rows: readonly GroupChatSummary[]): Map<string, SeenRow> => new Map(rows.map((row) => [row.chatId, row]));

/** A new message this person should hear about. A muted chat or Community speaks up only when they are mentioned. */
function isNews(row: GroupChatSummary, before: SeenRow | undefined): boolean {
  // A chat that only just appeared was joined or has come back into the list; its waiting messages are not news.
  if (!before || row.isArchived || row.lastMessageType === 'system' || !row.lastMessagePreview) return false;
  if (row.lastActivityAt <= before.lastActivityAt || row.unreadCount <= before.unreadCount) return false;
  return (!toCommunityItem(row, Date.now()).isMuted && !row.isCommunityMuted) || row.mentionCount > before.mentionCount;
}

/**
 * The app's own banner for community chat messages, for members who turned the phone's notifications off for Ourlime.
 * With them on, the push already shows a banner while the app is open, and two for one message would be noise.
 */
export function useGroupChatBanners(): void {
  useEffect(() => {
    let seen: Map<string, SeenRow> | null = null;
    return useGroupChatStore.subscribe(({ rows }) => {
      if (rows.data === null) {
        seen = null;
        return;
      }
      if (rows.source !== 'network') return;
      const before = seen;
      seen = seenRows(rows.data);
      if (!before) return;
      const news = rows.data.filter((row) => isNews(row, before.get(row.chatId)) && !groupChatResourceService.isOpen(row.chatId));
      if (news.length === 0) return;
      void pushNotificationService.canShowSystemBanners().then((isShownByPhone) => {
        if (isShownByPhone) return;
        news.forEach((row) => inAppNotificationService.showNotification({
          id: `group:${row.chatId}:${row.lastActivityAt}`,
          kind: 'message',
          title: `${row.name} · ${row.communityTitle}`,
          body: communityPreview(row, ''),
          avatarUrl: row.imageUrl || row.communityImageUrl || null,
          destination: { type: 'group_message', destinationKind: 'community', communityId: row.communityId, chatId: row.chatId },
        }));
      });
    });
  }, []);
}
