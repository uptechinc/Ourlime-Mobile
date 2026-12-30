import type { GroupChatAddSkip, GroupChatHome, GroupChatKind, GroupChatVisibility, GroupChatWho } from '@/lib/types/groupChat';

/** Wording shared by the community chat screens. */

const HOUR_MS = 60 * 60 * 1000;

export const MUTE_CHOICES = [
  { label: '1 hour', durationMs: HOUR_MS },
  { label: '8 hours', durationMs: 8 * HOUR_MS },
  { label: '24 hours', durationMs: 24 * HOUR_MS },
  { label: '1 week', durationMs: 7 * 24 * HOUR_MS },
  { label: 'Always', durationMs: null },
] as const;

export const VISIBILITY_CHOICES: readonly { value: GroupChatVisibility; label: string; detail: string }[] = [
  { value: 'open', label: 'Open', detail: 'Anyone in the Community can join' },
  { value: 'request', label: 'Ask to join', detail: 'A group admin approves each person' },
  { value: 'hidden', label: 'Hidden', detail: 'Only people in the group can find it' },
];

export const WHO_CHOICES: readonly { value: GroupChatWho; label: string }[] = [
  { value: 'all', label: 'Everyone in the group' },
  { value: 'admins', label: 'Only group admins' },
];

const DAY_MS = 24 * HOUR_MS;
/** "Off", "24 hours", "7 days": how long messages stay before they disappear, or a pin stays. */
export const disappearLabel = (durationMs: number): string => (durationMs <= 0 ? 'Off' : durationMs <= DAY_MS ? '24 hours' : `${Math.round(durationMs / DAY_MS)} days`);

export const labelOf = <TValue extends string>(choices: readonly { value: TValue; label: string }[], value: TValue): string => choices.find((choice) => choice.value === value)?.label ?? '';

/** Everyone in a Community is in its Announcements; leaving the Community is the only way out. */
export const canLeaveGroupChat = (kind: GroupChatKind): boolean => kind !== 'announcements';

/**
 * Where "New group with the same people" makes its group: in the Community when this person may create groups there,
 * otherwise outside it. Null while the Community is not loaded, so the wrong form never shows.
 */
export const similarGroupPlace = (communityId: string, home: Pick<GroupChatHome, 'canCreate'> | null): 'community' | 'standalone' | null => (
  !communityId ? 'standalone' : !home ? null : home.canCreate ? 'community' : 'standalone'
);

export const peopleCount = (count: number): string => `${count} ${count === 1 ? 'person' : 'people'}`;

const SKIP_REASONS: { [reason in GroupChatAddSkip['reason']]: string } = {
  banned: 'banned from the Community',
  unavailable: 'cannot be added',
  full: 'the group is full',
  limit: 'you added many people this hour, try again later',
};

/** One sentence about who was not added, or null when everyone was. One person is named with the reason. */
export function describeSkipped(skipped: readonly GroupChatAddSkip[], nameOf: (userId: string) => string): string | null {
  if (skipped.length === 0) return null;
  const [first] = skipped;
  if (skipped.length === 1) return `${nameOf(first.userId) || 'One person'} was not added: ${SKIP_REASONS[first.reason]}.`;
  const isSameReason = skipped.every((skip) => skip.reason === first.reason);
  const names = skipped.slice(0, 3).map((skip) => nameOf(skip.userId)).filter(Boolean);
  const rest = skipped.length - names.length;
  const who = names.length === 0 ? peopleCount(skipped.length) : `${names.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}`;
  return isSameReason && first.reason !== 'unavailable' ? `Not added, ${SKIP_REASONS[first.reason]}: ${who}.` : `Not added: ${who}.`;
}

/** What "Everyone in the Community" does to a new group. The number is left out until it is known. */
export const everyoneNow = (memberCount: number | undefined): string => `${memberCount && memberCount > 1 ? `All ${memberCount.toLocaleString()} people are` : 'Everyone is'} added now, and anyone who joins later`;

/** One sentence about who may not be removed, or null when nobody had to stay. */
export function describeKept(kept: readonly string[], nameOf: (userId: string) => string): string | null {
  if (kept.length === 0) return null;
  const names = kept.slice(0, 3).map(nameOf).filter(Boolean);
  const rest = kept.length - names.length;
  return `${peopleCount(kept.length)} had to stay${names.length > 0 ? `: ${names.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}` : ''}.`;
}
