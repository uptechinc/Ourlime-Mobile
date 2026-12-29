import type { Timestamp } from 'firebase/firestore';
import { messagingService, type FullMessage } from '@/lib/messaging/MessagingService';
import type { ReplyReference } from '@/lib/types/message';

/** The time of day, with the day when it was not today. Never "5m ago": a message on screen is not drawn again as time passes. */
export function formatMessageTime(ts: Timestamp | { seconds: number; nanoseconds: number } | undefined): string {
    if (!ts) return '';
    const date = new Date((ts.seconds ?? 0) * 1000);
    const h = date.getHours();
    const m = date.getMinutes();
    const ampm = h >= 12 ? 'PM' : 'AM';
    const dh = h % 12 || 12;
    const timeStr = `${dh}:${m.toString().padStart(2, '0')} ${ampm}`;
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return timeStr;
    if (date.toDateString() === yesterday.toDateString()) return `Yesterday ${timeStr}`;
    return `${date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ${timeStr}`;
}

export function getMsgId(message: FullMessage): string {
    return messagingService.getMessageIdentity(message);
}

/** Reply timestamps are Firestore Timestamps from the app and plain {seconds, nanoseconds} maps from the website. */
export function readReplySeconds(value: unknown): number | undefined {
    if (typeof value !== 'object' || value === null) return undefined;
    if ('seconds' in value && typeof value.seconds === 'number') return value.seconds;
    if ('_seconds' in value && typeof value._seconds === 'number') return value._seconds;
    return undefined;
}

/** Index of a reply's original among the loaded messages (by id, else by send time and sender), or -1. */
export function findReplyTarget(messages: FullMessage[], reply: ReplyReference): number {
    const byId = messages.findIndex((message) => getMsgId(message) === reply.messageId);
    if (byId >= 0) return byId;
    const seconds = readReplySeconds(reply.originalTimestamp);
    if (seconds === undefined) return -1;
    const sameSecond = (message: FullMessage) => message.timestamp.seconds === seconds;
    const bySender = messages.findIndex((message) => sameSecond(message) && message.senderId === reply.originalSenderId);
    return bySender >= 0 ? bySender : messages.findIndex(sameSecond);
}
