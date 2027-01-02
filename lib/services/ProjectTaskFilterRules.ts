import { statusOfTask } from '@/lib/types/projectWork';
import type { Priority, Task, WorkflowStatus } from '@/lib/types/project';
import { localDateKey, parseDateKey } from './ProjectDateRules';
import { projectInsightRules } from './ProjectInsightRules';

export type TaskDueChoice = '' | 'overdue' | 'on_time' | 'today' | 'this_week' | 'no_date';
export type TaskStateChoice = '' | 'open' | 'finished';

/** What the project's task views show. Nothing picked means "any"; several values in one list mean "one of these". */
export type ProjectTaskFilter = {
  search: string;
  /** User IDs, or 'unassigned'. */
  people: string[];
  /** IDs in the project's workflow. */
  statusIds: string[];
  priorities: Priority[];
  tags: string[];
  due: TaskDueChoice;
  /** Milestone IDs, or 'none'. */
  milestoneIds: string[];
  state: TaskStateChoice;
  /** Finished in the week that starts on this Monday ('YYYY-MM-DD'). */
  finishedWeek: string;
  /** Only open tasks that wait on another open task. */
  isWaiting: boolean;
};
export const EMPTY_TASK_FILTER: ProjectTaskFilter = { search: '', people: [], statusIds: [], priorities: [], tags: [], due: '', milestoneIds: [], state: '', finishedWeek: '', isWaiting: false };

export type TaskFilterKey = Exclude<keyof ProjectTaskFilter, 'search'>;
export type TaskFilterChip = { id: string; key: TaskFilterKey; /** The one value of a list; '' for a filter that has a single value. */ value: string; label: string };
export type TaskFilterContext = { workflow: readonly WorkflowStatus[]; today: string };
export type TaskFilterNames = { workflow: readonly WorkflowStatus[]; personName: (userId: string) => string; milestoneName: (milestoneId: string) => string };

export const DUE_CHOICES: readonly { value: Exclude<TaskDueChoice, ''>; label: string }[] = [
  { value: 'overdue', label: 'Overdue' }, { value: 'today', label: 'Due today' }, { value: 'this_week', label: 'Due in 7 days' },
  { value: 'on_time', label: 'Not overdue' }, { value: 'no_date', label: 'No date' },
];
export const PRIORITY_NAMES: { [priority in Priority]: string } = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' };
const WEEK = 7;

const isText = (value: unknown): value is string => typeof value === 'string';
const isPriority = (value: string): value is Priority => value in PRIORITY_NAMES;
/** A stored list, or the single value an older version of the app kept. */
const readList = (list: unknown, single: unknown): string[] => [...new Set((Array.isArray(list) ? list : [single]).filter((value): value is string => isText(value) && value !== ''))];

/** The filter shared by the list, board, calendar and timeline; dashboard numbers are counted with it too. Pure. */
export class ProjectTaskFilterRules {
  public apply(tasks: readonly Task[], filter: ProjectTaskFilter, { workflow, today }: TaskFilterContext): Task[] {
    const term = filter.search.trim().toLowerCase();
    const lastDay = projectInsightRules.addDays(today, WEEK);
    const byId = filter.isWaiting ? projectInsightRules.indexById(tasks) : null;
    return tasks.filter((task) => {
      if (task.archived === true) return false;
      if (term && !`${task.title} ${task.description} ${task.tags.join(' ')}`.toLowerCase().includes(term)) return false;
      if (filter.priorities.length > 0 && !filter.priorities.includes(task.priority)) return false;
      if (filter.statusIds.length > 0 && !filter.statusIds.includes(statusOfTask(workflow, task).id)) return false;
      if (filter.milestoneIds.length > 0 && !filter.milestoneIds.includes(task.milestoneId || 'none')) return false;
      if (filter.tags.length > 0 && !filter.tags.some((tag) => task.tags.includes(tag))) return false;
      if (filter.people.length > 0 && !filter.people.some((person) => (person === 'unassigned' ? projectInsightRules.isUnassigned(task) : projectInsightRules.isAssignedTo(task, person)))) return false;
      const isOpen = projectInsightRules.isOpen(task);
      if (filter.state === 'open' && !isOpen) return false;
      if (filter.state === 'finished' && task.status !== 'done') return false;
      if (filter.finishedWeek && this.finishedWeekOf(task) !== filter.finishedWeek) return false;
      if (byId && projectInsightRules.blockers(task, byId).length === 0) return false;
      return this.matchesDue(task, filter.due, today, lastDay);
    });
  }

  public isFiltered(filter: ProjectTaskFilter): boolean {
    return Boolean(filter.search.trim()) || this.pickedCount(filter) > 0;
  }

  /** How many values are picked, the search box not counted. */
  public pickedCount(filter: ProjectTaskFilter): number {
    return this.keys().reduce((count, key) => { const value = filter[key]; return count + (Array.isArray(value) ? value.length : Number(Boolean(value))); }, 0);
  }

  /** One short label per picked value, so each can be taken off by itself. */
  public chips(filter: ProjectTaskFilter, names: TaskFilterNames): TaskFilterChip[] {
    return this.keys().flatMap((key): TaskFilterChip[] => {
      const picked = filter[key];
      if (Array.isArray(picked)) return picked.map((value) => ({ id: `${key}:${value}`, key, value, label: this.labelOf(key, value, filter, names) }));
      return picked ? [{ id: key, key, value: '', label: this.labelOf(key, '', filter, names) }] : [];
    });
  }

  public without(filter: ProjectTaskFilter, { key, value }: Pick<TaskFilterChip, 'key' | 'value'>): ProjectTaskFilter {
    const picked = filter[key];
    return { ...filter, [key]: Array.isArray(picked) ? picked.filter((entry) => entry !== value) : EMPTY_TASK_FILTER[key] };
  }

  /** Every tag in use, and the ones picked that no task has any more, so they can still be taken off. */
  public tagChoices(tasks: readonly Task[], filter: ProjectTaskFilter): string[] {
    return [...new Set([...tasks.flatMap((task) => task.tags), ...filter.tags])].filter(Boolean).sort((first, second) => first.localeCompare(second));
  }

  /** The Monday of the week a day is in. */
  public weekStart(day: string): string {
    const date = parseDateKey(day);
    return date ? localDateKey(new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1 - (date.getDay() || WEEK))) : '';
  }

  /** The Monday of the week a task was finished in, on this phone's calendar; '' when it is not done or the day is not known. */
  public finishedWeekOf(task: Pick<Task, 'status' | 'completedAt'>): string {
    const at = task.status === 'done' && task.completedAt ? new Date(task.completedAt) : null;
    return at && !Number.isNaN(at.getTime()) ? this.weekStart(localDateKey(at)) : '';
  }

  /** A filter read from storage: unknown or broken values become "any". */
  public read(value: unknown): ProjectTaskFilter {
    if (!value || typeof value !== 'object') return EMPTY_TASK_FILTER;
    const stored = value as { [key: string]: unknown };
    const due = DUE_CHOICES.find((choice) => choice.value === stored.due)?.value ?? '';
    return {
      search: '',
      people: readList(stored.people, stored.person),
      statusIds: readList(stored.statusIds, stored.statusId),
      priorities: readList(stored.priorities, stored.priority).filter(isPriority),
      tags: readList(stored.tags, ''),
      due,
      milestoneIds: readList(stored.milestoneIds, stored.milestoneId),
      state: stored.state === 'open' || stored.state === 'finished' ? stored.state : '',
      finishedWeek: isText(stored.finishedWeek) && parseDateKey(stored.finishedWeek) ? stored.finishedWeek : '',
      isWaiting: stored.isWaiting === true,
    };
  }

  private keys(): TaskFilterKey[] {
    return ['state', 'people', 'statusIds', 'priorities', 'due', 'finishedWeek', 'milestoneIds', 'tags', 'isWaiting'];
  }

  private labelOf(key: TaskFilterKey, value: string, filter: ProjectTaskFilter, names: TaskFilterNames): string {
    if (key === 'state') return filter.state === 'open' ? 'Open' : 'Finished';
    if (key === 'people') return value === 'unassigned' ? 'Unassigned' : names.personName(value);
    if (key === 'statusIds') return names.workflow.find((status) => status.id === value)?.name ?? 'Removed status';
    if (key === 'priorities') return isPriority(value) ? `${PRIORITY_NAMES[value]} priority` : '';
    if (key === 'tags') return `Tag: ${value}`;
    if (key === 'due') return DUE_CHOICES.find((choice) => choice.value === filter.due)?.label ?? '';
    if (key === 'finishedWeek') return `Finished in the week of ${projectInsightRules.shortDate(filter.finishedWeek)}`;
    if (key === 'milestoneIds') return value === 'none' ? 'No milestone' : names.milestoneName(value) || 'Deleted milestone';
    return 'Waiting on other tasks';
  }

  private matchesDue(task: Task, choice: TaskDueChoice, today: string, lastDay: string): boolean {
    if (!choice) return true;
    const due = (task.dueDate || '').slice(0, 10);
    if (choice === 'no_date') return !due;
    if (choice === 'overdue') return projectInsightRules.isOverdue(task, today);
    if (choice === 'on_time') return !projectInsightRules.isOverdue(task, today);
    if (choice === 'today') return due === today;
    return Boolean(due) && due >= today && due <= lastDay;
  }
}

export const projectTaskFilterRules = new ProjectTaskFilterRules();
