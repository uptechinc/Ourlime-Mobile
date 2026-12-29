import type { Comment, TaskAuditLogEntry } from '@/lib/types/project';

export type TaskActivityItem = { kind: 'comment'; id: string; at: string; comment: Comment } | { kind: 'change'; id: string; at: string; /** The newest one. */ entry: TaskAuditLogEntry; /** Quick repeats shown as one line. */ count: number };
/** How the screen names what an entry only has as an ID or a day. */
export type TaskHistoryNames = {
  /** "You" for the person looking. */
  person: (userId: string) => string;
  milestone: (id: string) => string;
  day: (day: string) => string;
};
type Thread<TEntry> = { entries: readonly TEntry[]; hasMore: boolean };

/** History entries that only repeat what the comment itself shows. */
const COMMENT_ACTIONS = ['comment', 'comment_added', 'edit_comment', 'delete_comment'];

/** Changes by one person this close together are one line. */
const JOIN_MS = 10 * 60_000;
const FIELD_NAMES: { [field: string]: string } = {
  title: 'title', description: 'description', status: 'status', priority: 'priority', assignees: 'people', startDate: 'start date', dueDate: 'due date', estimatedTime: 'estimate',
  tags: 'tags', dependencies: 'tasks it waits on', recurrence: 'repeat', milestoneId: 'milestone',
};
const REMOVABLE_FIELDS = ['startDate', 'dueDate', 'estimatedTime', 'milestoneId'];
const PRIORITY_NAMES: { [priority: string]: string } = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' };
/** Same phrases as the website's ProjectTaskHistoryRules. One of, or several of, the same thing. */
const PHRASES: { [action: string]: { one: string; many?: (count: number) => string } } = {
  create: { one: 'created the task' }, archive: { one: 'archived the task' }, restore: { one: 'restored the task' }, delete: { one: 'deleted the task' },
  add_subtask: { one: 'added a checklist item', many: (count) => `added ${count} checklist items` },
  delete_subtask: { one: 'deleted a checklist item', many: (count) => `deleted ${count} checklist items` },
  time: { one: 'logged time', many: (count) => `logged time ${count} times` },
  add_attachment: { one: 'added a file', many: (count) => `added ${count} files` },
  delete_attachment: { one: 'removed a file', many: (count) => `removed ${count} files` },
};
/** Names older entries were saved with. */
const OLD_NAMES: { [action: string]: string } = {
  task_created: 'create', created: 'create', task_updated: 'update', status_changed: 'status', subtask_added: 'add_subtask', subtask_updated: 'update_subtask', toggle_subtask: 'update_subtask',
  time_entry_added: 'time', attachment_added: 'add_attachment', attachment_deleted: 'delete_attachment',
};
const kindOf = (action: string): string => OLD_NAMES[action] ?? action;

/** The change an entry carries; entries from before it was saved have none. */
export function readAuditChange(data: { changed?: unknown; to?: unknown }): Pick<TaskAuditLogEntry, 'changed' | 'to'> {
  return {
    ...(Array.isArray(data.changed) ? { changed: data.changed.filter((field): field is string => typeof field === 'string') } : {}),
    ...(typeof data.to === 'string' ? { to: data.to } : {}),
  };
}

const oldestOf = (thread: Thread<{ timestamp: string }>): string => thread.entries.reduce((oldest, entry) => (!oldest || entry.timestamp < oldest ? entry.timestamp : oldest), '');

/** Comments and changes of a task as one list. Pure. */
export class ProjectTaskActivityRules {
  /**
   * Oldest first. Each thread loads its own pages, so nothing older than the shorter one is shown yet: otherwise
   * comments would appear with the changes between them missing.
   */
  public merge(comments: Thread<Comment>, history: Thread<TaskAuditLogEntry>): TaskActivityItem[] {
    const start = [comments, history].filter((thread) => thread.hasMore).map(oldestOf).sort().at(-1) ?? '';
    const items = [
      ...comments.entries.map((comment): TaskActivityItem => ({ kind: 'comment', id: comment.id, at: comment.timestamp, comment })),
      ...history.entries.filter((entry) => !COMMENT_ACTIONS.includes(entry.action)).map((entry): TaskActivityItem => ({ kind: 'change', id: entry.id, at: entry.timestamp, entry, count: 1 })),
    ].filter((item) => item.at >= start).sort((first, second) => first.at.localeCompare(second.at));
    return items.reduce<TaskActivityItem[]>((shown, item) => {
      const last = shown.at(-1);
      if (item.kind === 'change' && last?.kind === 'change' && this.joins(last.entry, item.entry)) shown[shown.length - 1] = { ...item, count: last.count + 1 };
      else shown.push(item);
      return shown;
    }, []);
  }

  /** What follows the person's name: "changed the due date to Dec 29". */
  public text(entry: TaskAuditLogEntry, count: number, names: TaskHistoryNames): string {
    const kind = kindOf(entry.action);
    if (kind === 'update' || kind === 'status') return this.update(entry, kind === 'status' ? ['status'] : entry.changed ?? [], names);
    if (kind === 'update_subtask') return this.checklist(entry, count);
    const phrase = PHRASES[kind];
    if (!phrase) return 'updated the task';
    if (count > 1) return phrase.many?.(count) ?? phrase.one;
    const detail = this.detail(entry);
    return `${phrase.one}${entry.to ? `: ${entry.to}` : ''}${detail ? `. ${detail}` : ''}`;
  }

  private joins(older: TaskAuditLogEntry, newer: TaskAuditLogEntry): boolean {
    return newer.userId === older.userId && kindOf(newer.action) === kindOf(older.action) && (newer.changed ?? []).join() === (older.changed ?? []).join()
      && !this.detail(newer) && !this.detail(older) && Math.abs(Date.parse(newer.timestamp) - Date.parse(older.timestamp)) <= JOIN_MS;
  }

  /** Entries used to carry the action's own code as their detail; that says nothing. */
  private detail(entry: TaskAuditLogEntry): string {
    const plain = entry.detail.trim();
    return kindOf(plain) === kindOf(entry.action) || /^[a-z]+(_[a-z]+)*$/.test(plain) ? '' : plain;
  }

  private checklist(entry: TaskAuditLogEntry, count: number): string {
    const [field = ''] = entry.changed ?? [];
    const verb = (entry.changed ?? []).length === 1 ? { completed: 'ticked off', reopened: 'unticked', title: 'renamed', assignee: 'changed who does', dueDate: 'changed the date of' }[field] ?? 'changed' : 'changed';
    // Repeats may be about the same item more than once, so they are not counted as items.
    if (count > 1) return `${verb} checklist items ${count} times`;
    return entry.to ? `${verb} ${field === 'title' ? 'a checklist item to ' : ''}"${entry.to}"` : `${verb} a checklist item`;
  }

  private update(entry: TaskAuditLogEntry, changed: readonly string[], names: TaskHistoryNames): string {
    const fields = changed.filter((field) => FIELD_NAMES[field]);
    if (fields.length === 0) return 'updated the task';
    if (fields.length > 1) return `changed the ${fields.slice(0, -1).map((field) => FIELD_NAMES[field]).join(', ')} and ${FIELD_NAMES[fields[fields.length - 1]]}`;
    const [field] = fields;
    const to = entry.to ?? '';
    if (field === 'assignees') {
      if (!to) return entry.to === undefined ? 'changed who does the task' : 'took everyone off the task';
      return `assigned it to ${to === 'all' ? 'everyone' : to.split(',').map((userId) => { const name = names.person(userId); return name === 'You' ? 'you' : name; }).join(', ')}`;
    }
    if (field === 'title') return to ? `renamed the task to "${to}"` : 'changed the title';
    if (!to && entry.to !== undefined && REMOVABLE_FIELDS.includes(field)) return `removed the ${FIELD_NAMES[field]}`;
    const value = !to ? '' : field === 'startDate' || field === 'dueDate' ? names.day(to.slice(0, 10)) : field === 'priority' ? PRIORITY_NAMES[to] ?? to
      : field === 'milestoneId' ? names.milestone(to) : field === 'estimatedTime' ? `${to} h` : to;
    return value ? `changed the ${FIELD_NAMES[field]} to ${value}` : `changed the ${FIELD_NAMES[field]}`;
  }

  /** Which threads to page next: the ones that hold the list back. */
  public behind(comments: Thread<Comment>, history: Thread<TaskAuditLogEntry>): { comments: boolean; history: boolean } {
    if (!comments.hasMore || !history.hasMore) return { comments: comments.hasMore, history: history.hasMore };
    const commentStart = oldestOf(comments); const historyStart = oldestOf(history);
    return { comments: commentStart >= historyStart, history: historyStart >= commentStart };
  }
}

export const projectTaskActivityRules = new ProjectTaskActivityRules();
