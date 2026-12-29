import { useEffect } from 'react';
import { callKind } from '@/lib/calls/groupCallRules';
import { communityPreview, toCommunityItem } from '@/lib/messaging/chatList';
import { auth } from '@/lib/firebaseConfig';
import { groupChatResourceService } from '@/lib/services/GroupChatResourceService';
import { inAppNotificationService } from '@/lib/services/InAppNotificationService';
import { pushNotificationService } from '@/lib/services/PushNotificationService';
import { useGroupChatStore } from '@/lib/store/useGroupChatStore';
import type { GroupChatSummary } from '@/lib/types/groupChat';

type SeenRow = Pick<GroupChatSummary, 'unreadCount' | 'mentionCount' | 'lastActivityAt' | 'ongoingCall'>;

/** A call goes on for a while, so one that started before this is not announced any more. */
const NEW_CALL_MS = 2 * 60_000;

const seenRows = (rows: readonly GroupChatSummary[]): Map<string, SeenRow> => new Map(rows.map((row) => [row.chatId, row]));

/** Not muted, and not set to mentions only. */
const isListening = (row: GroupChatSummary): boolean => row.notifyFor !== 'mentions' && !toCommunityItem(row, Date.now()).isMuted && !row.isCommunityMuted;

/** A new message this person should hear about. A muted chat or Community speaks up only when they are mentioned. */
function isNews(row: GroupChatSummary, before: SeenRow | undefined): boolean {
  // A chat that only just appeared was joined or has come back into the list; its waiting messages are not news.
  if (!before || row.isArchived || row.lastMessageType === 'system' || !row.lastMessagePreview) return false;
  if (row.lastActivityAt <= before.lastActivityAt || row.unreadCount <= before.unreadCount) return false;
  return isListening(row) || row.mentionCount > before.mentionCount;
}

/** A call someone else just started. The same chats stay quiet as for messages. */
function isNewCall(row: GroupChatSummary, before: SeenRow | undefined, viewerId: string): boolean {
  const { ongoingCall: call } = row;
  if (!before || !call || call.callId === before.ongoingCall?.callId || call.startedBy === viewerId) return false;
  return !row.isArchived && isListening(row) && Date.now() - call.startedAt < NEW_CALL_MS;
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
      const elsewhere = rows.data.filter((row) => !groupChatResourceService.isOpen(row.chatId));
      const news = elsewhere.filter((row) => isNews(row, before.get(row.chatId)));
      const viewerId = auth.currentUser?.uid ?? '';
      const calls = elsewhere.filter((row) => isNewCall(row, before.get(row.chatId), viewerId));
      if (news.length + calls.length === 0) return;
      void pushNotificationService.canShowSystemBanners().then((isShownByPhone) => {
        if (isShownByPhone) return;
        calls.forEach((row) => {
          const { ongoingCall: call } = row;
          if (!call) return;
          inAppNotificationService.showNotification({
            id: `call:${call.callId}`,
            kind: 'message',
            title: `Group call in ${row.name}`,
            body: `${call.startedByName} started a ${callKind(call.isVideo)}`,
            avatarUrl: row.imageUrl || row.communityImageUrl || null,
            destination: { type: 'group_message', destinationKind: 'community', communityId: row.communityId, chatId: row.chatId, callId: call.callId },
          });
        });
        news.forEach((row) => inAppNotificationService.showNotification({
          id: `group:${row.chatId}:${row.lastActivityAt}`,
          kind: 'message',
          title: [row.name, row.communityTitle].filter(Boolean).join(' · '),
          body: communityPreview(row, ''),
          avatarUrl: row.imageUrl || row.communityImageUrl || null,
          destination: { type: 'group_message', destinationKind: 'community', communityId: row.communityId, chatId: row.chatId },
        }));
      });
    });
  }, []);
}
