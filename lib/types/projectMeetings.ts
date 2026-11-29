/**
 * eProjects meeting records (minutes) with action items (functions/src/ProjectMeetingService.ts). Mirrored unchanged in
 * shared/types/projectMeetings.ts and Ourlime-Mobile/lib/types/projectMeetings.ts.
 * Behind the server flag EPROJECTS_MEETINGS (off unless it is exactly "enabled").
 */
export const PROJECT_MEETING_LIMITS = {
  title: 200,
  notes: 20000,
  decisions: 50,
  decisionLength: 500,
  actionItems: 50,
  actionText: 500,
  attendees: 100,
  meetingsPerProject: 500,
  pageSize: 20,
} as const;

export type ProjectMeetingActionStatus = 'open' | 'converted' | 'done';
export type ProjectMeetingActionItem = {
  id: string;
  text: string;
  ownerUid: string;
  dueDate: string;
  status: ProjectMeetingActionStatus;
  /** Set once the item became a project task. */
  taskId: string;
};
export type ProjectMeeting = {
  id: string;
  title: string;
  /** Calendar day the meeting was held, YYYY-MM-DD. */
  heldAt: string;
  attendees: string[];
  notes: string;
  decisions: string[];
  actionItems: ProjectMeetingActionItem[];
  revision: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
};
/** What a client sends; a converted item's status and task are set only by the server. */
export type ProjectMeetingActionItemInput = { id: string; text: string; ownerUid: string; dueDate: string; status: 'open' | 'done' | 'converted' };
export type ProjectMeetingFieldsInput = {
  title?: string;
  heldAt?: string;
  attendees?: string[];
  notes?: string;
  decisions?: string[];
  actionItems?: ProjectMeetingActionItemInput[];
};
export type ProjectMeetingListResult =
  | { enabled: false }
  | { enabled: true; meetings: ProjectMeeting[]; cursor: string | null; canCreate: boolean; canManage: boolean };
export type ProjectMeetingMutationResult = { meetingId: string; revision: number };
export type ProjectMeetingConvertResult = { meetingId: string; actionItemId: string; taskId: string; revision: number };

const readText = (value: unknown): string => (typeof value === 'string' ? value : '');
const readTexts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []);
const readCount = (value: unknown): number => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0);

/** Pure. One action item as stored or sent by the server; anything malformed becomes an open item without a task. */
export function decodeProjectMeetingActionItem(value: unknown): ProjectMeetingActionItem | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as { [key: string]: unknown };
  const id = readText(record.id);
  if (!id) return null;
  const status: ProjectMeetingActionStatus = record.status === 'converted' || record.status === 'done' ? record.status : 'open';
  return { id, text: readText(record.text), ownerUid: readText(record.ownerUid), dueDate: readText(record.dueDate), status, taskId: readText(record.taskId) };
}

/** Pure. One meeting from a server response. */
export function decodeProjectMeeting(value: unknown): ProjectMeeting | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as { [key: string]: unknown };
  const id = readText(record.id);
  if (!id) return null;
  const items = Array.isArray(record.actionItems) ? record.actionItems : [];
  return {
    id, title: readText(record.title) || 'Untitled meeting', heldAt: readText(record.heldAt), attendees: readTexts(record.attendees), notes: readText(record.notes),
    decisions: readTexts(record.decisions), actionItems: items.flatMap((item) => { const decoded = decodeProjectMeetingActionItem(item); return decoded ? [decoded] : []; }),
    revision: readCount(record.revision), createdBy: readText(record.createdBy), createdAt: readText(record.createdAt), updatedAt: readText(record.updatedAt), updatedBy: readText(record.updatedBy),
  };
}

/** Pure. The meeting_list response; anything that is not an enabled list reads as switched off. */
export function decodeProjectMeetingList(value: unknown): ProjectMeetingListResult {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { enabled: false };
  const record = value as { [key: string]: unknown };
  if (record.enabled !== true) return { enabled: false };
  const meetings = Array.isArray(record.meetings) ? record.meetings.flatMap((entry) => { const decoded = decodeProjectMeeting(entry); return decoded ? [decoded] : []; }) : [];
  return { enabled: true, meetings, cursor: readText(record.cursor) || null, canCreate: record.canCreate === true, canManage: record.canManage === true };
}
