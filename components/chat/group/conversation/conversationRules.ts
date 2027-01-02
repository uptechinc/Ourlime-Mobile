import { differenceInCalendarDays, format, isSameDay, isToday, isYesterday } from 'date-fns';
import { joinsAlbum, locationTitle } from '@/lib/chat/groupMessageFeatures';
import { stripTextFormat } from '@/lib/chat/textFormat';
import { contactText as directContactText, locationText as directLocationText } from '@/lib/messaging/directMessages';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { GROUP_CHAT_LIMITS, type GroupChatMember, type GroupMessage, type GroupMessageDraft, type GroupMessageReply, type GroupPoll } from '@/lib/types/groupChat';

/** Messages by one person this close together are one run, with the name and face once. */
const RUN_GAP_MS = 10 * 60 * 1000;

export type TimelineItem =
  | { kind: 'day'; key: string; timestamp: number }
  | { kind: 'new'; key: string }
  | { kind: 'system'; key: string; message: GroupTimelineMessage }
  /** album: photos and videos sent together, shown as one; message is the first of them. */
  | { kind: 'message'; key: string; message: GroupTimelineMessage; album?: GroupTimelineMessage[]; isFirstOfRun: boolean; isLastOfRun: boolean }
  | { kind: 'typing'; key: string; userIds: readonly string[] };

type TimelineOptions = {
  viewerId: string;
  /** Messages from others after this time are new; null for no line. */
  unreadFrom: number | null;
  /** Older messages are not loaded yet. */
  hasOlder: boolean;
  /** Who is typing now, shown after the newest message. */
  typingUserIds: readonly string[];
};

/** Who a message is from: imported messages may have only a name. */
export const senderKey = (message: Pick<GroupMessage, 'senderId' | 'senderName'>): string => message.senderId || `name:${message.senderName}`;

export const firstNameOf = (name: string): string => name.trim().split(/\s+/)[0] || 'Someone';

/** Day lines, the "New messages" line, system lines, and messages grouped in runs. `messages`: oldest first. */
export function buildTimelineItems(messages: readonly GroupTimelineMessage[], { viewerId, unreadFrom, hasOlder, typingUserIds }: TimelineOptions): TimelineItem[] {
  const items: TimelineItem[] = [];
  let previous: GroupTimelineMessage | null = null;
  // With everything on the phone unread, the first unread message may be further up: no line in the wrong place.
  let needsNewLine = unreadFrom !== null && (!hasOlder || (messages.length > 0 && messages[0].timestamp <= unreadFrom));
  for (const message of messages) {
    // The key has the message in it: when older messages of the same day arrive, the line moves and the reader does not.
    if (!previous || !isSameDay(previous.timestamp, message.timestamp)) items.push({ kind: 'day', key: `day-${message.id}`, timestamp: message.timestamp });
    if (needsNewLine && unreadFrom !== null && message.timestamp > unreadFrom && message.senderId !== viewerId && message.type !== 'system' && !message.localState) {
      needsNewLine = false;
      items.push({ kind: 'new', key: 'new-messages' });
    }
    previous = message;
    if (message.type === 'system') {
      items.push({ kind: 'system', key: message.id, message });
      continue;
    }
    const last = items[items.length - 1];
    const lastMessage = last?.kind === 'message' ? last.album?.at(-1) ?? last.message : null;
    const continuesRun = last?.kind === 'message' && lastMessage !== null && senderKey(lastMessage) === senderKey(message) && message.timestamp - lastMessage.timestamp < RUN_GAP_MS;
    if (continuesRun && joinsAlbum(lastMessage, message)) {
      items[items.length - 1] = { ...last, album: [...(last.album ?? [last.message]), message] };
      continue;
    }
    if (continuesRun) items[items.length - 1] = { ...last, isLastOfRun: false };
    items.push({ kind: 'message', key: message.id, message, isFirstOfRun: !continuesRun, isLastOfRun: true });
  }
  if (typingUserIds.length > 0) items.push({ kind: 'typing', key: 'typing', userIds: typingUserIds });
  return items;
}

export function formatDayLabel(timestamp: number): string {
  const date = new Date(timestamp);
  if (isToday(date)) return 'Today';
  if (isYesterday(date)) return 'Yesterday';
  const now = new Date();
  const daysAgo = differenceInCalendarDays(now, date);
  if (daysAgo > 0 && daysAgo < 7) return format(date, 'EEEE');
  return format(date, date.getFullYear() === now.getFullYear() ? 'EEEE d MMMM' : 'd MMMM yyyy');
}

/** Day and time, where there is no day line above (search results, starred messages). */
export function formatMoment(timestamp: number): string {
  const date = new Date(timestamp);
  if (isToday(date)) return format(date, 'h:mm a');
  if (isYesterday(date)) return 'Yesterday';
  return format(date, date.getFullYear() === new Date().getFullYear() ? 'd MMM' : 'd MMM yyyy');
}

/** "2:05 PM", "Yesterday, 2:05 PM", "3 Jan, 2:05 PM" */
export function formatReadTime(timestamp: number): string {
  const time = format(timestamp, 'h:mm a');
  return isToday(timestamp) ? time : `${formatMoment(timestamp)}, ${time}`;
}

/** Short text for a message where it is quoted, pinned or listed. */
export function describeGroupMessage(message: GroupMessage): string {
  if (message.isDeletedForEveryone) return 'Deleted message';
  // A place keeps its map link in the text; the name alone is easier to read.
  if (message.location) return `Location: ${locationTitle(message.location)}`;
  const text = stripTextFormat(message.message).trim();
  if (text) return text;
  if (message.poll) return `Poll: ${message.poll.question}`;
  if (message.task) return `Task: ${message.task.title}`;
  if (message.event) return `Event: ${message.event.title}`;
  if (message.contact) return `Contact: ${message.contact.name}`;
  if (message.type === 'voiceNote') return 'Voice note';
  if (message.type === 'sticker') return 'Sticker';
  if (message.attachment) {
    const fileType = message.attachment.fileType.toLowerCase();
    if (fileType.startsWith('image/')) return 'Photo';
    if (fileType.startsWith('video/')) return 'Video';
    return message.attachment.fileName || 'File';
  }
  return 'Message';
}

export const replyReferenceTo = (message: GroupMessage): GroupMessageReply => ({
  messageId: message.id,
  originalMessage: describeGroupMessage(message).slice(0, 200),
  originalSenderId: message.senderId,
  originalSenderName: message.senderName,
  ...(message.importedBy ? { isImported: true } : {}),
});

const FORWARDED_TYPES: readonly GroupMessage['type'][] = ['text', 'sticker', 'voiceNote', 'location', 'contact'];
/** Polls, events and tasks belong to the chat they were posted in; everything else can be sent on. */
export const canForwardMessage = (message: GroupTimelineMessage): boolean => !message.isDeletedForEveryone && !message.localState && FORWARDED_TYPES.includes(message.type);

/** 1:1 chats show a place or a person as text with a link. */
export function directForwardText(message: GroupMessage): string {
  if (message.location) return directLocationText(message.location);
  return message.contact ? directContactText(message.contact) : message.message;
}

/** albumId: photos sent together stay together, under an id of their own in the other chat. */
export function toForwardDraft(message: GroupMessage, albumId?: string): GroupMessageDraft {
  if (message.location) return { message: '', isForwarded: true, location: message.location };
  if (message.contact) return { message: '', isForwarded: true, contact: { userId: message.contact.userId } };
  return {
    message: message.message,
    isForwarded: true,
    ...(message.attachment ? { attachment: message.attachment, ...(albumId ? { albumId } : {}) } : {}),
    ...(message.stickerUrl ? { sticker: { stickerId: message.stickerId ?? '', stickerUrl: message.stickerUrl, packId: message.packId ?? '', stickerWidth: message.stickerWidth ?? 160, stickerHeight: message.stickerHeight ?? 160 } } : {}),
    ...(message.audioUrl ? { voiceNote: { audioUrl: message.audioUrl, audioDuration: message.audioDuration ?? 0 } } : {}),
  };
}

/** The person's whole choice after pressing one option. */
export function nextVote(poll: GroupPoll, optionId: string, userId: string): string[] {
  const chosen = poll.options.filter((option) => poll.votes[option.id]?.includes(userId)).map((option) => option.id);
  if (chosen.includes(optionId)) return chosen.filter((id) => id !== optionId);
  return poll.allowMultiple ? [...chosen, optionId] : [optionId];
}

/** How many different people voted. */
export const countVoters = (poll: GroupPoll): number => new Set(Object.values(poll.votes).flat()).size;

export type PollDraft = NonNullable<GroupMessageDraft['poll']>;

export type PollChoices = { allowMultiple: boolean; hidesVoters?: boolean; allowsNewOptions?: boolean; closesAt?: number };

/** The poll ready to send, or what is still wrong with it. */
export function readPollDraft(question: string, options: readonly string[], { allowMultiple, hidesVoters, allowsNewOptions, closesAt }: PollChoices): { poll: PollDraft } | { problem: string } {
  const filled = options.map((option) => option.trim()).filter(Boolean);
  if (!question.trim()) return { problem: 'Write a question.' };
  if (filled.length < 2) return { problem: 'Add at least two options.' };
  if (new Set(filled.map((option) => option.toLocaleLowerCase())).size !== filled.length) return { problem: 'Each option must be different.' };
  if (closesAt && closesAt <= Date.now()) return { problem: 'Choose a closing time that is still to come.' };
  return { poll: { question: question.trim(), options: filled, allowMultiple, ...(closesAt ? { closesAt } : {}), ...(hidesVoters ? { hidesVoters } : {}), ...(allowsNewOptions ? { allowsNewOptions } : {}) } };
}

/** The other people in the chat who have read a message, and those who were there and have not. */
export function splitReaders(members: readonly GroupChatMember[], message: Pick<GroupMessage, 'senderId' | 'timestamp'>): { read: GroupChatMember[]; waiting: GroupChatMember[] } {
  const others = members.filter((member) => member.userId !== message.senderId);
  return {
    read: others.filter((member) => member.lastReadAt >= message.timestamp),
    waiting: others.filter((member) => member.lastReadAt < message.timestamp && member.joinedAt <= message.timestamp),
  };
}

/** Everyone else has read up to this time; 0 when nobody else is known. */
export function everyoneReadUntil(members: readonly GroupChatMember[], viewerId: string): number {
  const others = members.filter((member) => member.userId !== viewerId);
  return others.length === 0 ? 0 : others.reduce((earliest, member) => Math.min(earliest, member.lastReadAt), Number.MAX_SAFE_INTEGER);
}

export const canMentionEveryone = (memberCount: number, isAdmin: boolean): boolean => isAdmin || memberCount <= GROUP_CHAT_LIMITS.mentionAllMembers;
