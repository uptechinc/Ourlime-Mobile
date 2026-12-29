import { format } from 'date-fns';
import type { GroupTimelineMessage } from '../messaging/groupTimeline';
import { GROUP_CHAT_LIMITS, type GroupChat, type GroupChatSummary, type GroupContact, type GroupEvent, type GroupEventResponse, type GroupLocation, type GroupMessage, type GroupPoll } from '../types/groupChat';

/** Rules of events, albums, pins, polls and selections in community chats. No React and no Firebase. */

/** The same as on the server: an event without an end time counts as over after this long. */
const EVENT_WITHOUT_END_MS = 2 * 3600_000;
/** Most messages one selection can hold: each is one request to forward or delete. */
export const MAX_SELECTED_MESSAGES = 30;

/** The pins whose time is not over. */
export function activePins(chat: Pick<GroupChat, 'pinnedMessageIds' | 'pinnedUntil'>, now: number): string[] {
  return chat.pinnedMessageIds.filter((id) => !(chat.pinnedUntil[id] <= now));
}

/** Why this text cannot become an option, or '' when it can. */
export function pollOptionProblem(poll: Pick<GroupPoll, 'options'>, text: string): string {
  const wanted = text.trim().toLocaleLowerCase();
  if (!wanted) return 'Write the option first.';
  if (poll.options.some((option) => option.text.trim().toLocaleLowerCase() === wanted)) return 'This option is already there.';
  return poll.options.length >= GROUP_CHAT_LIMITS.pollOptions ? `A poll can have ${GROUP_CHAT_LIMITS.pollOptions} options.` : '';
}

export const eventEnd = (event: Pick<GroupEvent, 'startsAt' | 'endsAt'>): number => event.endsAt ?? event.startsAt + EVENT_WITHOUT_END_MS;

export function peopleByResponse(event: Pick<GroupEvent, 'responses'>): Record<GroupEventResponse, string[]> {
  const people: Record<GroupEventResponse, string[]> = { going: [], maybe: [], no: [] };
  Object.entries(event.responses).forEach(([userId, response]) => people[response].push(userId));
  return people;
}

/** "Sat 3 Jan, 2:00 PM"; with the year when it is another one. */
export function formatEventMoment(timestamp: number, now = Date.now()): string {
  return format(timestamp, new Date(timestamp).getFullYear() === new Date(now).getFullYear() ? 'EEE d MMM, h:mm a' : 'EEE d MMM yyyy, h:mm a');
}

/** "Sat 3 Jan, 2:00 PM to 4:00 PM" */
export function formatEventTime({ startsAt, endsAt }: Pick<GroupEvent, 'startsAt' | 'endsAt'>, now = Date.now()): string {
  if (!endsAt || endsAt <= startsAt) return formatEventMoment(startsAt, now);
  const isSameDay = new Date(startsAt).toDateString() === new Date(endsAt).toDateString();
  return `${formatEventMoment(startsAt, now)} to ${isSameDay ? format(endsAt, 'h:mm a') : formatEventMoment(endsAt, now)}`;
}

/** What apps that do not know events show. The server keeps this text, in the sender's own time. */
export const eventText = (event: Pick<GroupEvent, 'title' | 'startsAt'>): string => `Event: ${event.title}, ${formatEventMoment(event.startsAt)}`;
export const mapUrl = ({ latitude, longitude }: Pick<GroupLocation, 'latitude' | 'longitude'>): string => `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
/** A map search for a place that has a name but no known position. */
export const mapSearchUrl = (place: string): string => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
export const locationTitle = ({ latitude, longitude, label }: GroupLocation): string => label || `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;
export const contactText = ({ name, userName }: GroupContact): string => `Contact: ${name}${userName ? ` (@${userName})` : ''}`;

const isAlbumItem = (message: GroupTimelineMessage): boolean => Boolean(message.albumId) && !message.isDeletedForEveryone && message.localState !== 'failed' && /^(image|video)\//i.test(message.attachment?.fileType ?? '');

/** True when a message goes into the album that ends with the one before it. */
export const joinsAlbum = (previous: GroupTimelineMessage, next: GroupTimelineMessage): boolean => (
  isAlbumItem(previous) && isAlbumItem(next) && previous.albumId === next.albumId && previous.senderId === next.senderId && !next.replyTo
);

export const mentionsPerson = (message: GroupMessage, userId: string): boolean => (
  message.senderId !== userId && message.type !== 'system' && !message.isDeletedForEveryone && (Boolean(message.mentionsAll) || Boolean(message.mentions?.includes(userId)))
);

/** What "Copy" puts on the clipboard: the text alone, or for several messages one line each with who and when. */
export function textToCopy(messages: readonly GroupMessage[], describe: (message: GroupMessage) => string): string {
  if (messages.length === 1) return messages[0].message || describe(messages[0]);
  return messages.map((message) => `[${format(message.timestamp, 'd MMM yyyy, h:mm a')}] ${message.senderName || 'Someone'}: ${message.message || describe(message)}`).join('\n');
}

const KIND_ORDER = { announcements: 0, general: 1, group: 2 } as const;

/** The groups of one Community this person is in, for jumping between them: Announcements, General, then the newest first. */
export function siblingGroups(rows: readonly GroupChatSummary[], communityId: string): GroupChatSummary[] {
  if (!communityId) return [];
  return rows.filter((row) => row.communityId === communityId)
    .sort((left, right) => KIND_ORDER[left.kind] - KIND_ORDER[right.kind] || right.lastActivityAt - left.lastActivityAt);
}
