import { statusOfTask } from '@/lib/types/projectWork';
import type { Priority, Task, WorkflowStatus } from '@/lib/types/project';
import { localDateKey, parseDateKey } from './ProjectDateRules';
import { projectInsightRules } from './ProjectInsightRules';

export type TaskDueChoice = '' | 'overdue' | 'on_time' | 'today' | 'this_week' | 'no_date';
export type TaskStateChoice = '' | 'open' | 'finished';

/** What the project's task views show. An empty value means "any". */
export type ProjectTaskFilter = {
  search: string;
  /** A user ID, or 'unassigned'. */
  person: string;
  /** ID in the project's workflow. */
  statusId: string;
  priority: Priority | '';
  due: TaskDueChoice;
  /** A milestone ID, or 'none'. */
  milestoneId: string;
  state: TaskStateChoice;
  /** Finished in the week that starts on this Monday ('YYYY-MM-DD'). */
  finishedWeek: string;
  /** Only open tasks that wait on another open task. */
  isWaiting: boolean;
};
export const EMPTY_TASK_FILTER: ProjectTaskFilter = { search: '', person: '', statusId: '', priority: '', due: '', milestoneId: '', state: '', finishedWeek: '', isWaiting: false };

export type TaskFilterKey = Exclude<keyof ProjectTaskFilter, 'search'>;
export type TaskFilterChip = { key: TaskFilterKey; label: string };
export type TaskFilterContext = { workflow: readonly WorkflowStatus[]; today: string };
export type TaskFilterNames = { workflow: readonly WorkflowStatus[]; personName: (userId: string) => string; milestoneName: (milestoneId: string) => string };

export const DUE_CHOICES: readonly { value: Exclude<TaskDueChoice, ''>; label: string }[] = [
  { value: 'overdue', label: 'Overdue' }, { value: 'today', label: 'Due today' }, { value: 'this_week', label: 'Due in 7 days' },
  { value: 'on_time', label: 'Not overdue' }, { value: 'no_date', label: 'No date' },
];
export const PRIORITY_NAMES: { [priority in Priority]: string } = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' };
const WEEK = 7;

const isText = (value: unknown): value is string => typeof value === 'string';

/** The filter shared by the list, board, calendar and timeline; dashboard numbers are counted with it too. Pure. */
export class ProjectTaskFilterRules {
  public apply(tasks: readonly Task[], filter: ProjectTaskFilter, { workflow, today }: TaskFilterContext): Task[] {
    const term = filter.search.trim().toLowerCase();
    const lastDay = projectInsightRules.addDays(today, WEEK);
    const byId = filter.isWaiting ? projectInsightRules.indexById(tasks) : null;
    return tasks.filter((task) => {
      if (task.archived === true) return false;
      if (term && !`${task.title} ${task.description} ${task.tags.join(' ')}`.toLowerCase().includes(term)) return false;
      if (filter.priority && task.priority !== filter.priority) return false;
      if (filter.statusId && statusOfTask(workflow, task).id !== filter.statusId) return false;
      if (filter.milestoneId && (task.milestoneId || 'none') !== filter.milestoneId) return false;
      if (filter.person && !(filter.person === 'unassigned' ? projectInsightRules.isUnassigned(task) : projectInsightRules.isAssignedTo(task, filter.person))) return false;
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

  /** How many filters are on, the search box not counted. */
  public pickedCount(filter: ProjectTaskFilter): number {
    return this.keys().filter((key) => Boolean(filter[key])).length;
  }

  /** One short label per filter that is on, so each can be taken off by itself. */
  public chips(filter: ProjectTaskFilter, names: TaskFilterNames): TaskFilterChip[] {
    return this.keys().filter((key) => Boolean(filter[key])).map((key) => ({ key, label: this.labelOf(key, filter, names) }));
  }

  public without(filter: ProjectTaskFilter, key: TaskFilterKey): ProjectTaskFilter {
    return { ...filter, [key]: EMPTY_TASK_FILTER[key] };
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
      person: isText(stored.person) ? stored.person : '',
      statusId: isText(stored.statusId) ? stored.statusId : '',
      priority: isText(stored.priority) && stored.priority in PRIORITY_NAMES ? stored.priority as Priority : '',
      due,
      milestoneId: isText(stored.milestoneId) ? stored.milestoneId : '',
      state: stored.state === 'open' || stored.state === 'finished' ? stored.state : '',
      finishedWeek: isText(stored.finishedWeek) && parseDateKey(stored.finishedWeek) ? stored.finishedWeek : '',
      isWaiting: stored.isWaiting === true,
    };
  }

  private keys(): TaskFilterKey[] {
    return ['state', 'person', 'statusId', 'priority', 'due', 'finishedWeek', 'milestoneId', 'isWaiting'];
  }

  private labelOf(key: TaskFilterKey, filter: ProjectTaskFilter, names: TaskFilterNames): string {
    if (key === 'state') return filter.state === 'open' ? 'Open' : 'Finished';
    if (key === 'person') return filter.person === 'unassigned' ? 'Unassigned' : names.personName(filter.person);
    if (key === 'statusId') return names.workflow.find((status) => status.id === filter.statusId)?.name ?? 'Removed status';
    if (key === 'priority') return filter.priority ? `${PRIORITY_NAMES[filter.priority]} priority` : '';
    if (key === 'due') return DUE_CHOICES.find((choice) => choice.value === filter.due)?.label ?? '';
    if (key === 'finishedWeek') return `Finished in the week of ${projectInsightRules.shortDate(filter.finishedWeek)}`;
    if (key === 'milestoneId') return filter.milestoneId === 'none' ? 'No milestone' : names.milestoneName(filter.milestoneId);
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
