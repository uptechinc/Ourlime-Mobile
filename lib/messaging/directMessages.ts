/**
 * Rules of 1:1 chat messages (chats/{chatId}/messages) that the website, its server and the app share: reactions, pins,
 * albums, the unread line, shared places and contacts, call results and search. Copy: Ourlime-Mobile/lib/messaging/directMessages.ts.
 * Keep the two files identical. No imports, so every runtime can compile it.
 *
 * Older apps read the same documents. Places and contacts therefore stay ordinary text messages: the text says what it is
 * and has a link, and the extra field only adds the card.
 */

export type DirectLocation = { latitude: number; longitude: number; label: string };
export type DirectContact = { userId: string; name: string; userName: string; profileImage: string };
/** On chats/{chatId}.pinnedMessages, seen by both people. Milliseconds; expiresAt 0 means until it is unpinned. */
export type DirectPin = { messageId: string; pinnedBy: string; pinnedAt: number; expiresAt: number };
/** Where a quoted message comes from, when that is a group ("Reply privately"). Saved inside replyTo. */
export type QuotedGroup = { originalSenderName?: string; groupChatId?: string; groupName?: string; groupCommunityId?: string };
export type ReactionMap = { [emoji: string]: string[] };
export type DirectCallEvent = {
  callType: 'voice' | 'video';
  endReason: 'declined' | 'canceled' | 'missed' | 'remote_ended' | 'failed' | 'answered_elsewhere' | null;
  /** Seconds both people were connected. Missing on older calls. */
  durationSec?: number;
};

export const DIRECT_CHAT_LIMITS = {
  pinnedMessages: 3,
  albumItems: 10,
  /** Each forwarded message is one send, so a selection stays small. */
  selectedMessages: 30,
  locationLabel: 200,
  reactionLength: 32,
} as const;

/** The text that takes the place of a message deleted for everyone. */
export const DELETED_MESSAGE_TEXT = 'This message was deleted';
/** Everything a message carries beside its text. It leaves the record when the message is deleted for everyone. */
export const DELETED_CONTENT_FIELDS: readonly string[] = [
  'attachment', 'stickerId', 'stickerUrl', 'packId', 'stickerWidth', 'stickerHeight', 'stickerData', 'audioUrl', 'audioDuration', 'voiceNoteData',
  'albumId', 'location', 'contact', 'replyTo', 'isForwarded',
];

const DAY_MS = 24 * 3600 * 1000;
export const DIRECT_PIN_DURATIONS: readonly { label: string; milliseconds: number }[] = [
  { label: '24 hours', milliseconds: DAY_MS },
  { label: '7 days', milliseconds: 7 * DAY_MS },
  { label: '30 days', milliseconds: 30 * DAY_MS },
];

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const readText = (value: unknown, maxLength: number): string => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, maxLength) : '');

// ── Reactions ──

/** The emoji this person reacted with. Older apps could leave several; the first one counts. */
export function reactionOf(reactions: ReactionMap | undefined, userId: string): string | null {
  return Object.entries(reactions ?? {}).find(([, userIds]) => Array.isArray(userIds) && userIds.includes(userId))?.[0] ?? null;
}

/** One reaction per person: the same emoji again takes it off, another one replaces it. */
export function applyReaction(reactions: ReactionMap | undefined, userId: string, emoji: string): ReactionMap {
  const hadSame = (reactions?.[emoji] ?? []).includes(userId);
  const next: ReactionMap = {};
  Object.entries(reactions ?? {}).forEach(([key, userIds]) => {
    const others = Array.isArray(userIds) ? userIds.filter((id) => typeof id === 'string' && id !== userId) : [];
    if (others.length > 0) next[key] = others;
  });
  if (!hadSame) next[emoji] = [...(next[emoji] ?? []), userId];
  return next;
}

/** An emoji and nothing else, or '' when it is not one. */
export function readReactionEmoji(value: unknown): string {
  const emoji = typeof value === 'string' ? value.trim() : '';
  return emoji.length <= DIRECT_CHAT_LIMITS.reactionLength && !/[\sA-Za-z]/.test(emoji) && /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(emoji) ? emoji : '';
}

// ── Pins ──

/** The pins of a chat document that have not ended, newest first. */
export function readPins(value: unknown, now: number): DirectPin[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry: unknown): DirectPin[] => {
    if (!isRecord(entry) || typeof entry.messageId !== 'string' || !entry.messageId) return [];
    const expiresAt = typeof entry.expiresAt === 'number' ? entry.expiresAt : 0;
    if (expiresAt > 0 && expiresAt <= now) return [];
    return [{ messageId: entry.messageId, pinnedBy: typeof entry.pinnedBy === 'string' ? entry.pinnedBy : '', pinnedAt: typeof entry.pinnedAt === 'number' ? entry.pinnedAt : 0, expiresAt }];
  }).sort((left, right) => right.pinnedAt - left.pinnedAt).slice(0, DIRECT_CHAT_LIMITS.pinnedMessages);
}

/** With a new pin in front. The oldest one makes room when there are three. */
export function addPin(pins: readonly DirectPin[], pin: DirectPin): DirectPin[] {
  return [pin, ...pins.filter((entry) => entry.messageId !== pin.messageId)].slice(0, DIRECT_CHAT_LIMITS.pinnedMessages);
}

export function removePin(pins: readonly DirectPin[], messageId: string): DirectPin[] {
  return pins.filter((entry) => entry.messageId !== messageId);
}

// ── Places and contacts ──

export function readLocation(value: unknown): DirectLocation | null {
  if (!isRecord(value)) return null;
  const { latitude, longitude } = value;
  if (typeof latitude !== 'number' || typeof longitude !== 'number' || !Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return { latitude, longitude, label: readText(value.label, DIRECT_CHAT_LIMITS.locationLabel) };
}

export function readContact(value: unknown): DirectContact | null {
  if (!isRecord(value) || typeof value.userId !== 'string' || !value.userId || value.userId.length > 128 || value.userId.includes('/')) return null;
  const userName = readText(value.userName, 100);
  if (!userName) return null;
  return { userId: value.userId, name: readText(value.name, 200) || userName, userName, profileImage: typeof value.profileImage === 'string' ? value.profileImage.slice(0, 2000) : '' };
}

const formatCoordinate = (value: number): string => String(Number(value.toFixed(5)));
export const locationTitle = (location: DirectLocation): string => location.label || `${formatCoordinate(location.latitude)}, ${formatCoordinate(location.longitude)}`;
export const locationUrl = (location: DirectLocation): string => `https://www.google.com/maps/search/?api=1&query=${formatCoordinate(location.latitude)},${formatCoordinate(location.longitude)}`;
export const contactPath = (contact: Pick<DirectContact, 'userName'>): string => `/profile/${encodeURIComponent(contact.userName)}`;

/** One line for the chat list, notifications and quotes. */
export const locationSummary = (location: DirectLocation): string => `Location: ${locationTitle(location)}`;
export const contactSummary = (contact: DirectContact): string => `Contact: ${contact.name}`;
/** The text saved in the message, which is all an older app shows. */
export const locationText = (location: DirectLocation): string => `${locationSummary(location)}\n${locationUrl(location)}`;
export const contactText = (contact: DirectContact): string => `${contactSummary(contact)}\nhttps://ourlime.com${contactPath(contact)}`;

// ── Reply privately ──

/** The group a quote came from, or null for an ordinary quote in this chat. */
export function readQuotedGroup(replyTo: unknown): { senderName: string; chatId: string; name: string; communityId: string } | null {
  if (!isRecord(replyTo)) return null;
  const chatId = readText(replyTo.groupChatId, 128);
  if (!chatId) return null;
  return { chatId, name: readText(replyTo.groupName, 120), senderName: readText(replyTo.originalSenderName, 200), communityId: readText(replyTo.groupCommunityId, 128) };
}

// ── Calls ──

export function formatCallLength(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

/** What happened in a call, for the line in the chat. `isCaller`: whether the reader made the call. */
export function describeCall(callEvent: DirectCallEvent | undefined, isCaller: boolean): string {
  if (!callEvent) return 'Call ended';
  const kind = callEvent.callType === 'video' ? 'video call' : 'voice call';
  const kindTitle = callEvent.callType === 'video' ? 'Video call' : 'Voice call';
  switch (callEvent.endReason) {
    case 'declined': return isCaller ? `${kindTitle} declined` : `You declined a ${kind}`;
    case 'missed': return isCaller ? `${kindTitle}, no answer` : `Missed ${kind}`;
    case 'canceled': return isCaller ? `You cancelled a ${kind}` : `Missed ${kind}`;
    case 'failed': return `${kindTitle} did not connect`;
    case 'answered_elsewhere': return `${kindTitle} answered on another device`;
    default: return callEvent.durationSec && callEvent.durationSec > 0 ? `${kindTitle}, ${formatCallLength(callEvent.durationSec)}` : `${kindTitle} ended`;
  }
}

// ── Albums ──

type AlbumMessage = { id?: string; senderId: string; albumId?: string; isDeletedForEveryone?: boolean; attachment?: { fileType?: string } };
const isAlbumItem = (message: AlbumMessage): boolean => Boolean(message.id && message.albumId && !message.isDeletedForEveryone && /^(image|video)\//.test(message.attachment?.fileType ?? ''));

/** Photos and videos sent together: neighbours with the same album. Keyed by the first one's id; alone, a photo is no album. */
export function findAlbums<TMessage extends AlbumMessage>(messages: readonly TMessage[]): Map<string, TMessage[]> {
  const albums = new Map<string, TMessage[]>();
  let start = 0;
  while (start < messages.length) {
    const first = messages[start];
    let end = start + 1;
    if (isAlbumItem(first)) {
      while (end < messages.length && isAlbumItem(messages[end]) && messages[end].albumId === first.albumId && messages[end].senderId === first.senderId) end += 1;
      if (first.id && end - start > 1) albums.set(first.id, messages.slice(start, end));
    }
    start = end;
  }
  return albums;
}

// ── Unread line ──

type UnreadMessage = { id?: string; receiverId?: string; status?: string; timestamp: { seconds: number } };

/** The first message that was waiting, unread, when the chat was opened. Messages that arrive later need no line. Oldest first. */
export function findFirstUnread(messages: readonly UnreadMessage[], viewerId: string, openedAt: number): { messageId: string; count: number } | null {
  const waiting = messages.filter((message) => message.id && message.receiverId === viewerId && message.status !== 'read' && message.timestamp.seconds * 1000 <= openedAt);
  return waiting[0]?.id ? { messageId: waiting[0].id, count: waiting.length } : null;
}

// ── Search ──

type SearchableMessage = { message?: string; isDeletedForEveryone?: boolean; attachment?: { fileName?: string }; location?: { label?: string }; contact?: { name?: string; userName?: string } };

/** Whether the words are in what the person reads: the text, the file name, the place or the contact. */
export function matchesSearch(message: SearchableMessage, query: string): boolean {
  const words = query.trim().toLocaleLowerCase();
  if (!words || message.isDeletedForEveryone || message.message?.startsWith('[SYS:')) return false;
  const text = message.location || message.contact ? '' : message.message;
  return [text, message.attachment?.fileName, message.location?.label, message.contact?.name, message.contact?.userName]
    .some((part) => typeof part === 'string' && part.toLocaleLowerCase().includes(words));
}
