import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mentionsPerson } from '@/lib/chat/groupMessageFeatures';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';

type UnreadMentions = { mentionIds: string[]; markMentionsSeen: (messageIds: readonly string[]) => void };

const NOTHING_SEEN: ReadonlySet<string> = new Set();

/** Loaded messages that mention this person and were not on screen yet, oldest first. `unreadFrom`: when the chat was read last, null for all read. */
export function useUnreadMentions(messages: readonly GroupTimelineMessage[], userId: string, unreadFrom: number | null): UnreadMentions {
  const [openedAt] = useState(() => Date.now());
  const [seen, setSeen] = useState(NOTHING_SEEN);
  const from = unreadFrom ?? openedAt;
  const mentionIds = useMemo(() => messages.filter((message) => message.timestamp > from && !seen.has(message.id) && mentionsPerson(message, userId)).map((message) => message.id), [from, messages, seen, userId]);
  const mentionIdsRef = useRef(mentionIds);
  useEffect(() => { mentionIdsRef.current = mentionIds; }, [mentionIds]);

  const markMentionsSeen = useCallback((messageIds: readonly string[]) => {
    const now = messageIds.filter((id) => mentionIdsRef.current.includes(id));
    if (now.length > 0) setSeen((current) => new Set([...current, ...now]));
  }, []);
  return { mentionIds, markMentionsSeen };
}
