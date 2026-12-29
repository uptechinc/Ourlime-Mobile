import { Timestamp } from 'firebase/firestore';
import type { FullMessage } from '@/lib/messaging/MessagingService';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';

export type GroupBubbleMessage = FullMessage & { id: string };

// One bubble copy per message object, so an unchanged message keeps its bubble from redrawing.
const bubbleCopies = new WeakMap<GroupTimelineMessage, GroupBubbleMessage>();

/**
 * A community chat message in the shape MessageBubble draws. Polls, tasks, events, places and contacts have no
 * bubble of their own there: draw them with `renderContent`, and system lines outside the bubble.
 */
export function toBubbleMessage(message: GroupTimelineMessage, chatId: string): GroupBubbleMessage {
  const known = bubbleCopies.get(message);
  if (known) return known;
  const { timestamp, type, replyTo, poll: _poll, task: _task, event: _event, location: _location, contact: _contact, albumId: _albumId, replyCount: _replyCount, expiresAt: _expiresAt, isLocalCopy: _isLocalCopy, ...shared } = message;
  const copy: GroupBubbleMessage = {
    ...shared,
    receiverId: chatId,
    status: 'sent',
    timestamp: Timestamp.fromMillis(timestamp),
    type: type === 'sticker' || type === 'voiceNote' ? type : 'text',
    ...(replyTo ? { replyTo: { ...replyTo, originalTimestamp: Timestamp.fromMillis(0) } } : {}),
  };
  bubbleCopies.set(message, copy);
  return copy;
}

// Readable on the chat background: about 4.5:1 or more in each theme. White letters are readable on the light ones.
const LIGHT_COLORS = ['#b45309', '#1d4ed8', '#be123c', '#0e7490', '#7e22ce', '#15803d', '#a21caf', '#475569'] as const;
const DARK_COLORS = ['#fbbf24', '#60a5fa', '#fb7185', '#22d3ee', '#c084fc', '#4ade80', '#e879f9', '#cbd5e1'] as const;

/** The colour somebody starts from, wherever they write. */
function ownColorIndex(senderId: string): number {
  let hash = 0;
  for (const character of senderId) hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0;
  return hash % LIGHT_COLORS.length;
}

/**
 * One colour number per person, so nobody in a chat shares a colour until all are used. Those who joined first choose
 * first: somebody new never changes the colour of the others.
 */
export function assignSenderColors(members: readonly { userId: string; joinedAt: number }[]): Map<string, number> {
  const chosen = new Map<string, number>();
  let taken = new Set<number>();
  [...members].sort((left, right) => left.joinedAt - right.joinedAt || (left.userId < right.userId ? -1 : 1)).forEach(({ userId }) => {
    if (taken.size === LIGHT_COLORS.length) taken = new Set();
    let index = ownColorIndex(userId);
    while (taken.has(index)) index = (index + 1) % LIGHT_COLORS.length;
    taken.add(index);
    chosen.set(userId, index);
  });
  return chosen;
}

/** `colorIndex`: from assignSenderColors; without it (somebody who left) the person's own colour. */
export function groupSenderColor(senderId: string, isDark: boolean, colorIndex = ownColorIndex(senderId)): string {
  return (isDark ? DARK_COLORS : LIGHT_COLORS)[colorIndex];
}
