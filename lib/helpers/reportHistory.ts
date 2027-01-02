import type { ModerationHistoryItem, ReportActionTaken, ReportConversationEntry, ReportLogLine, ReportNotificationsSent } from '@/lib/types/reportHistory';

type Source = { [field: string]: unknown };
type SourceDocument = { id: string; data: unknown };

const isSource = (value: unknown): value is Source => typeof value === 'object' && value !== null && !Array.isArray(value);
const readText = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Milliseconds from a Firestore timestamp, a date or a number; 0 when there is none. */
export function readTimeMs(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (value instanceof Date) return value.getTime() || 0;
  if (typeof value === 'string') return Date.parse(value) || 0;
  if (!isSource(value)) return 0;
  const seconds = typeof value.seconds === 'number' ? value.seconds : value._seconds;
  return typeof seconds === 'number' ? seconds * 1000 : 0;
}

export function readActionTaken(value: unknown): ReportActionTaken | null {
  if (!isSource(value) || !readText(value.action)) return null;
  const takenAtMs = readTimeMs(value.timestamp);
  const duration = typeof value.duration === 'number' && value.duration > 0 ? value.duration : 0;
  return {
    action: readText(value.action),
    reason: readText(value.reason),
    durationLabel: readText(value.durationLabel),
    expiresAtMs: duration && takenAtMs ? takenAtMs + duration : 0,
    takenAtMs,
    moderatorId: readText(value.moderatorId),
  };
}

export function readNotificationsSent(value: unknown): ReportNotificationsSent | null {
  if (!isSource(value)) return null;
  const part = (source: unknown) => ({ reporter: isSource(source) && source.reporter === true, contentOwner: isSource(source) && source.contentOwner === true });
  return { inApp: part(value.inApp), email: part(value.email) };
}

/** Newest first, as on the website. */
export function readModerationHistory(documents: readonly SourceDocument[]): ModerationHistoryItem[] {
  return documents
    .flatMap(({ id, data }): ModerationHistoryItem[] => isSource(data)
      ? [{ id, action: readText(data.action), reason: readText(data.reason), createdAtMs: readTimeMs(data.createdAt), expiresAtMs: readTimeMs(data.expiresAt) }]
      : [])
    .sort((left, right) => right.createdAtMs - left.createdAtMs);
}

/** Oldest first: what happened to the report, step by step. */
export function readAuditLog(documents: readonly SourceDocument[]): ReportLogLine[] {
  return documents
    .flatMap(({ id, data }): ReportLogLine[] => isSource(data)
      ? [{ id, atMs: readTimeMs(data.timestamp) || readTimeMs(data.createdAt), text: [readText(data.action).replaceAll('_', ' '), readText(data.details)].filter(Boolean).join(': ') }]
      : [])
    .sort((left, right) => left.atMs - right.atMs);
}

export function readEmailLog(documents: readonly SourceDocument[]): ReportLogLine[] {
  return documents
    .flatMap(({ id, data }): ReportLogLine[] => {
      if (!isSource(data)) return [];
      const recipient = readText(data.recipientRole).replaceAll('_', ' ') || 'member';
      const error = readText(data.error);
      return [{ id, atMs: readTimeMs(data.createdAt), text: `To ${recipient}: ${readText(data.status) || 'unknown'}${error ? ` (${error})` : ''}` }];
    })
    .sort((left, right) => right.atMs - left.atMs);
}

/** The messages saved with a chat or group report, in the saved order. */
export function readReportConversation(values: readonly unknown[]): ReportConversationEntry[] {
  return values.flatMap((value, index): ReportConversationEntry[] => {
    if (!isSource(value)) return [];
    return [{
      id: readText(value.id) || `message-${index}`,
      senderId: readText(value.senderId),
      senderName: readText(value.senderName),
      claimedSenderName: readText(value.claimedSenderName),
      message: readText(value.message),
      type: readText(value.type),
      fileName: isSource(value.attachment) ? readText(value.attachment.fileName) : '',
      atMs: readTimeMs(value.timestampMs) || readTimeMs(value.timestamp),
    }];
  });
}
