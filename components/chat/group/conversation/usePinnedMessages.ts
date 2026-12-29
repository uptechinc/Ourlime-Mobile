import { useEffect, useMemo, useState } from 'react';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { groupChatMessageService } from '@/lib/services/GroupChatMessageService';

/** The chat's pinned messages, latest pin first as the server keeps them; ones that aren't on screen are loaded. Deleted ones are left out. */
export function usePinnedMessages(chatId: string, pinnedIds: readonly string[], messages: readonly GroupTimelineMessage[], userId: string): GroupTimelineMessage[] {
  const [loaded, setLoaded] = useState<ReadonlyMap<string, GroupTimelineMessage>>(new Map());

  useEffect(() => {
    if (pinnedIds.length === 0) return;
    let isCurrent = true;
    void Promise.all(pinnedIds.map((id) => groupChatMessageService.loadMessage(chatId, id).catch(() => null))).then((found) => {
      if (!isCurrent) return;
      setLoaded(new Map(found.flatMap((message) => (message ? [[message.id, message] as const] : []))));
    });
    return () => { isCurrent = false; };
  }, [chatId, pinnedIds]);

  return useMemo(() => {
    if (pinnedIds.length === 0) return [];
    const onScreen = new Map(messages.map((message) => [message.id, message]));
    return pinnedIds.flatMap((id) => {
      const message = onScreen.get(id) ?? loaded.get(id);
      return message && !message.isDeletedForEveryone && !message.deletedFor?.includes(userId) ? [message] : [];
    });
  }, [loaded, messages, pinnedIds, userId]);
}
