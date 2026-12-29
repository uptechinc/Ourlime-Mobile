import { projectInsightRules } from './ProjectInsightRules';
import { localDateKey } from './ProjectDateRules';
import { statusOfTask, type MyWork, type ProjectReminder, type ProjectStatus, type WorkProject, type WorkStep, type WorkTask } from '@/lib/types/projectWork';

export type MyWorkView = 'assigned' | 'delegated' | 'done';
export type MyWorkGroupId = 'overdue' | 'today' | 'week' | 'later' | 'none' | 'steps' | 'done';
/** One line of the My work list: a group's heading, a task, or a checklist item someone was given. */
export type MyWorkRow = { kind: 'group'; id: MyWorkGroupId; label: string; count: number } | { kind: 'task'; group: MyWorkGroupId; task: WorkTask } | { kind: 'step'; step: WorkStep };

const GROUPS: readonly { id: Exclude<MyWorkGroupId, 'done' | 'steps'>; label: string }[] = [
  { id: 'overdue', label: 'Overdue' }, { id: 'today', label: 'Today' }, { id: 'week', label: 'Next 7 days' }, { id: 'later', label: 'Later' }, { id: 'none', label: 'No date' },
];
const NONE: MyWork = { assigned: [], done: [], delegated: [], projects: [], reminders: [], steps: [], truncated: false };

/** How My work is arranged, and how each change looks before the server answers. Pure; applying a change twice is the same as once. */
export class ProjectMyWorkRules {
  public groupOf(task: Pick<WorkTask, 'dueDate'>, today: string): Exclude<MyWorkGroupId, 'done' | 'steps'> {
    const due = (task.dueDate ?? '').slice(0, 10);
    if (!due) return 'none';
    if (due < today) return 'overdue';
    if (due === today) return 'today';
    return due <= projectInsightRules.addDays(today, 7) ? 'week' : 'later';
  }

  /** Headings and tasks in one list, soonest first. Empty groups are left out. */
  public rows(work: MyWork, view: MyWorkView, today: string): MyWorkRow[] {
    if (view === 'done') return this.doneRows(work.done, today);
    const byGroup = new Map<MyWorkGroupId, WorkTask[]>();
    [...work[view]].sort((first, second) => this.compare(first, second)).forEach((task) => {
      const group = this.groupOf(task, today);
      byGroup.set(group, [...(byGroup.get(group) ?? []), task]);
    });
    const groups = GROUPS.flatMap(({ id, label }): MyWorkRow[] => {
      const tasks = byGroup.get(id) ?? [];
      return tasks.length ? [{ kind: 'group', id, label, count: tasks.length }, ...tasks.map((task): MyWorkRow => ({ kind: 'task', group: id, task }))] : [];
    });
    const steps = view === 'assigned' ? work.steps ?? [] : [];
    return steps.length ? [...groups, { kind: 'group', id: 'steps', label: 'Checklist items', count: steps.length }, ...steps.map((step): MyWorkRow => ({ kind: 'step', step }))] : groups;
  }

  /** The date to show beside a task. Its group already says "today" or "no date", so only the time is left there. */
  public dueText(task: Pick<WorkTask, 'dueDate'>, group: MyWorkGroupId, today: string): string {
    const due = task.dueDate ?? '';
    if (!due || group === 'none' || group === 'done') return '';
    const [, hour, minute] = /T(\d{2}):(\d{2})/.exec(due) ?? [];
    const time = hour ? new Date(2000, 0, 1, Number(hour), Number(minute)).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }) : '';
    if (group === 'today') return time;
    const day = group === 'week'
      ? new Date(Number(due.slice(0, 4)), Number(due.slice(5, 7)) - 1, Number(due.slice(8, 10))).toLocaleDateString(undefined, { weekday: 'long' })
      : projectInsightRules.shortDate(due, today);
    return time ? `${day}, ${time}` : day;
  }

  /** The project's status a finished or reopened task goes to. */
  public targetStatus(project: WorkProject | undefined, category: 'done' | 'todo'): ProjectStatus {
    return statusOfTask(project?.workflow ?? [], { status: category });
  }

  /** The task's own status, found again by its name (My work carries no status ID). */
  public statusOf(project: WorkProject | undefined, task: Pick<WorkTask, 'status' | 'statusName'>): ProjectStatus {
    return project?.workflow.find((entry) => entry.category === task.status && entry.name === task.statusName) ?? statusOfTask(project?.workflow ?? [], task);
  }

  /** The task with this status, in the list it now belongs to. */
  public withStatus(work: MyWork, task: WorkTask, status: ProjectStatus, currentUserId: string, now: string): MyWork {
    const isDone = status.category === 'done';
    const known = [...work.assigned, ...work.delegated, ...work.done].find((entry) => this.isSame(entry, task)) ?? task;
    const next: WorkTask = { ...known, status: status.category, statusName: status.name, statusColor: status.color, completedAt: isDone ? known.completedAt ?? now : null };
    const isMine = next.assignedToAll || next.assignees.includes(currentUserId);
    const without = this.without(work, task);
    // A task given to someone else leaves this person's lists when it is finished.
    if (isDone) return isMine ? { ...without, done: [next, ...without.done] } : without;
    return isMine ? { ...without, assigned: [...without.assigned, next] } : { ...without, delegated: [...without.delegated, next] };
  }

  public withDueDate(work: MyWork, task: WorkTask, dueDate: string | null): MyWork {
    const change = (entry: WorkTask): WorkTask => (this.isSame(entry, task) ? { ...entry, dueDate } : entry);
    return { ...work, assigned: work.assigned.map(change), delegated: work.delegated.map(change), done: work.done.map(change) };
  }

  public withTask(work: MyWork, task: WorkTask, currentUserId: string): MyWork {
    // Once the server's own copy is there it wins.
    if ([...work.assigned, ...work.delegated, ...work.done].some((entry) => this.isSame(entry, task))) return work;
    if (task.assignedToAll || task.assignees.includes(currentUserId)) return { ...work, assigned: [...work.assigned, task] };
    return task.assignees.length > 0 ? { ...work, delegated: [...work.delegated, task] } : work;
  }

  public withReminder(work: MyWork, reminder: ProjectReminder): MyWork {
    const others = work.reminders.filter((entry) => entry.id !== reminder.id);
    return { ...work, reminders: this.openReminders([...others, reminder]) };
  }

  public withoutReminder(work: MyWork, reminderId: string): MyWork {
    return { ...work, reminders: work.reminders.filter((entry) => entry.id !== reminderId) };
  }

  /** Reminders still to act on, soonest first. */
  public openReminders(reminders: readonly ProjectReminder[]): ProjectReminder[] {
    return reminders.filter((entry) => entry.status !== 'done').sort((first, second) => first.remindAt - second.remindAt);
  }

  /** A saved copy read back from the phone: anything missing is empty. */
  public readSaved(value: Partial<MyWork> | null | undefined): MyWork | null {
    if (!value || typeof value !== 'object') return null;
    const list = <TItem>(items: TItem[] | undefined): TItem[] => (Array.isArray(items) ? items : []);
    return { ...NONE, assigned: list(value.assigned), done: list(value.done), delegated: list(value.delegated), projects: list(value.projects), reminders: list(value.reminders), steps: list(value.steps), truncated: value.truncated === true };
  }

  /** Finished work under the day it was finished, newest first. */
  private doneRows(done: readonly WorkTask[], today: string): MyWorkRow[] {
    const byDay = new Map<string, WorkTask[]>();
    [...done].sort((first, second) => (second.completedAt ?? '').localeCompare(first.completedAt ?? '')).forEach((task) => {
      const day = task.completedAt ? localDateKey(new Date(task.completedAt)) : '';
      byDay.set(day, [...(byDay.get(day) ?? []), task]);
    });
    const label = (day: string): string => (!day ? 'Earlier' : day === today ? 'Today' : day === projectInsightRules.addDays(today, -1) ? 'Yesterday' : projectInsightRules.shortDate(day, today));
    return [...byDay].flatMap(([day, tasks]): MyWorkRow[] => [{ kind: 'group', id: 'done', label: label(day), count: tasks.length }, ...tasks.map((task): MyWorkRow => ({ kind: 'task', group: 'done', task }))]);
  }

  private without(work: MyWork, task: WorkTask): MyWork {
    const keep = (entry: WorkTask): boolean => !this.isSame(entry, task);
    return { ...work, assigned: work.assigned.filter(keep), delegated: work.delegated.filter(keep), done: work.done.filter(keep) };
  }

  private isSame(first: WorkTask, second: WorkTask): boolean {
    return first.taskId === second.taskId && first.projectId === second.projectId;
  }

  private compare(first: WorkTask, second: WorkTask): number {
    const [one, two] = [first.dueDate || '~', second.dueDate || '~'];
    const rank = { urgent: 0, high: 1, medium: 2, low: 3 };
    return one !== two ? (one < two ? -1 : 1) : rank[first.priority] - rank[second.priority] || first.title.localeCompare(second.title);
  }
}

export const projectMyWorkRules = new ProjectMyWorkRules();
