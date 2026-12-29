/**
 * Quick project work: my tasks across projects, reminders, bulk changes, invite links and a project's own statuses. One contract for
 * the website, the app and the server. Copies: functions/src/web/shared/types/projectWork.ts and
 * Ourlime-Mobile/lib/types/projectWork.ts. Keep the three files identical. No imports, so every runtime can compile it.
 *
 * Every action goes to the manageProjectWork Cloud Function in the app and POST /api/projects/work on the website.
 */

/** The five fixed task statuses. Installed app versions know only these, so a custom status always belongs to one of them. */
export type WorkStatus = 'todo' | 'in-progress' | 'blocked' | 'done' | 'cancelled';
export type WorkPriority = 'low' | 'medium' | 'high' | 'urgent';

/**
 * projects/{id}.workflow: the project's own statuses in display order. A task stores `status` (the fixed one) and, for a custom
 * status, `statusId`. A task without a known statusId shows the first workflow entry of its `status`.
 */
export type ProjectStatus = { id: string; name: string; color: string; category: WorkStatus };
export const DEFAULT_WORKFLOW: readonly ProjectStatus[] = [
  { id: 'todo', name: 'To do', color: '#64748b', category: 'todo' },
  { id: 'in-progress', name: 'In progress', color: '#2563eb', category: 'in-progress' },
  { id: 'blocked', name: 'Blocked', color: '#dc2626', category: 'blocked' },
  { id: 'done', name: 'Done', color: '#059669', category: 'done' },
  { id: 'cancelled', name: 'Cancelled', color: '#78716c', category: 'cancelled' },
];
export const WORKFLOW_LIMIT = 15;
/** The colours offered for a custom status. */
export const WORKFLOW_COLORS: readonly string[] = ['#64748b', '#2563eb', '#0891b2', '#059669', '#65a30d', '#ca8a04', '#ea580c', '#dc2626', '#db2777', '#9333ea', '#4f46e5', '#78716c'];

export function readWorkflow(value: unknown): ProjectStatus[] {
  if (!Array.isArray(value)) return [...DEFAULT_WORKFLOW];
  const categories = DEFAULT_WORKFLOW.map((entry) => entry.category);
  const seen = new Set<string>();
  const statuses = value.flatMap((entry): ProjectStatus[] => {
    if (!entry || typeof entry !== 'object') return [];
    const { id, name, color, category } = entry as { [key: string]: unknown };
    if (typeof id !== 'string' || !id || seen.has(id) || typeof name !== 'string' || !name.trim()) return [];
    if (typeof color !== 'string' || !categories.includes(category as WorkStatus)) return [];
    seen.add(id);
    return [{ id, name: name.trim(), color, category: category as WorkStatus }];
  });
  // Every fixed status stays reachable, because old app versions can still set it.
  DEFAULT_WORKFLOW.forEach((entry) => {
    if (!statuses.some((status) => status.category === entry.category)) statuses.push(entry);
  });
  return statuses;
}

/** The status to show for a task. */
export function statusOfTask(workflow: readonly ProjectStatus[], task: { status?: unknown; statusId?: unknown }): ProjectStatus {
  const exact = workflow.find((entry) => entry.id === task.statusId && entry.category === task.status);
  return exact ?? workflow.find((entry) => entry.category === task.status) ?? workflow[0] ?? DEFAULT_WORKFLOW[0];
}

/** A checklist item. The new fields are optional: older items and old app versions have only id, title, completed and createdAt. */
export type WorkSubtask = { id: string; title: string; completed: boolean; createdAt: string; assignee?: string; dueDate?: string | null };

export type WorkTask = {
  projectId: string;
  projectName: string;
  projectColor: string;
  taskId: string;
  title: string;
  status: WorkStatus;
  statusName: string;
  statusColor: string;
  priority: WorkPriority;
  startDate: string | null;
  dueDate: string | null;
  completedAt: string | null;
  assignees: string[];
  assignedToAll: boolean;
  createdBy: string;
  /** Version for the next change, and whether this person may make it. */
  version: number;
  canEdit: boolean;
  subtasksDone: number;
  subtasksTotal: number;
  /** Finishing it makes the next one, and opening it again can take that away. */
  repeats?: boolean;
};

/** An unfinished checklist item given to the person, on a task that is not theirs. */
export type WorkStep = { projectId: string; projectName: string; projectColor: string; taskId: string; taskTitle: string; stepId: string; title: string; dueDate: string | null };

export type WorkProject = { projectId: string; name: string; color: string; canCreate: boolean; workflow: ProjectStatus[]; members: WorkPerson[] };
export type WorkPerson = { userId: string; name: string; userName: string; profileImage: string; pending: boolean };

export type MyWork = {
  /** Open tasks assigned to the person (or to everyone). `done`: those and tasks they gave to others, finished in the last 14 days. */
  assigned: WorkTask[];
  done: WorkTask[];
  /** Open tasks the person made and gave to others. */
  delegated: WorkTask[];
  /** Checklist items for the person on tasks that are not in `assigned`. Missing from an older server. */
  steps?: WorkStep[];
  projects: WorkProject[];
  reminders: ProjectReminder[];
  /** True when a limit left something out. */
  truncated: boolean;
};

/** projectReminders/{id}: server-only. With a taskId it opens the task, without one it is a personal note. */
export type ProjectReminder = {
  id: string;
  title: string;
  note: string;
  projectId: string;
  taskId: string;
  remindAt: number;
  repeat: 'none' | 'daily' | 'weekdays' | 'weekly' | 'monthly';
  status: 'scheduled' | 'sent' | 'done';
  createdBy: string;
  /** Who is reminded; someone else only when both are in the task's project. */
  userId: string;
};

/** users/{uid}/private/projectAlerts. When the person hears about their own tasks. */
export type ProjectAlertSettings = {
  /** Minutes before the due time; -1 turns the alert off. A date without a time counts as 9:00 in timeZone. */
  dueLeadMinutes: number;
  overdue: boolean;
  /** Comments and status changes on tasks assigned to or made by the person. */
  activity: boolean;
  timeZone: string;
};
export const DEFAULT_ALERTS: ProjectAlertSettings = { dueLeadMinutes: 1440, overdue: true, activity: true, timeZone: 'UTC' };

export type BulkTaskPatch = {
  status?: WorkStatus;
  statusId?: string;
  priority?: WorkPriority;
  startDate?: string | null;
  dueDate?: string | null;
  milestoneId?: string;
  addAssignees?: string[];
  removeAssignees?: string[];
  addTags?: string[];
};
export type BulkTaskResult = { taskId: string; ok: boolean; version: number; error: string };

export type InviteOutcome = { target: string; status: 'invited' | 'emailed' | 'already_member' | 'already_invited' | 'failed'; reason: string };
export type ProjectInviteLink = { enabled: boolean; token: string; path: string; role: 'member' | 'contributor' | 'viewer' };

export type ProjectWorkInput =
  | { action: 'my_work' }
  | { action: 'bulk_update'; projectId: string; operationId: string; tasks: { taskId: string; version: number }[]; patch: BulkTaskPatch }
  | { action: 'bulk_archive'; projectId: string; operationId: string; tasks: { taskId: string; version: number }[] }
  | { action: 'workflow_update'; projectId: string; workflow: ProjectStatus[]; /** Where tasks of a removed status go: removed id to kept id. */ moves: { [removedId: string]: string } }
  /** targets: user ids, @usernames or emails, up to 50. */
  | { action: 'invite_many'; projectId: string; targets: string[]; role: 'admin' | 'manager' | 'member' | 'contributor' | 'viewer' }
  | { action: 'invite_link_get'; projectId: string }
  | { action: 'invite_link_set'; projectId: string; enabled: boolean; role: 'member' | 'contributor' | 'viewer'; reset: boolean }
  | { action: 'invite_link_preview'; token: string }
  | { action: 'invite_link_join'; token: string }
  | { action: 'reminder_list'; projectId?: string; taskId?: string }
  | { action: 'reminder_save'; id: string; title: string; note: string; projectId: string; taskId: string; remindAt: number; repeat: ProjectReminder['repeat']; userId: string }
  | { action: 'reminder_snooze'; id: string; remindAt: number }
  /** remindAt: the time that is done. A repeating reminder then moves to its next time; without it the reminder ends. */
  | { action: 'reminder_done'; id: string; remindAt?: number }
  | { action: 'reminder_delete'; id: string }
  | { action: 'alerts_get' }
  | { action: 'alerts_save'; settings: ProjectAlertSettings };
export type ProjectWorkAction = ProjectWorkInput['action'];
/** What is sent. `timeZone` is the device's (Intl): the server keeps the first one it sees for someone who never saved alert settings. */
export type ProjectWorkRequest = ProjectWorkInput & { timeZone?: string };

type Done = { success: true };
export type ProjectWorkResult = {
  my_work: MyWork;
  bulk_update: { results: BulkTaskResult[] };
  bulk_archive: { results: BulkTaskResult[] };
  workflow_update: { workflow: ProjectStatus[]; moved: number };
  invite_many: { results: InviteOutcome[] };
  invite_link_get: ProjectInviteLink;
  invite_link_set: ProjectInviteLink;
  invite_link_preview: { projectId: string; name: string; color: string; memberCount: number; role: string; alreadyMember: boolean; /** Missing from an older server. */ ownerName?: string };
  invite_link_join: { projectId: string };
  reminder_list: { reminders: ProjectReminder[] };
  reminder_save: ProjectReminder;
  reminder_snooze: Done;
  /** remindAt: when a repeating reminder comes next. */
  reminder_done: Done & { remindAt?: number };
  reminder_delete: Done;
  alerts_get: ProjectAlertSettings;
  alerts_save: ProjectAlertSettings;
};

export const PROJECT_WORK_LIMITS = { bulkTasks: 50, inviteTargets: 50, reminders: 200 } as const;
export const projectInvitePath = (token: string): string => `/projectManagement/join/${token}`;
export const projectTaskPath = (projectId: string, taskId: string): string => `/projectManagement/${projectId}?tab=tasks&task=${taskId}`;
