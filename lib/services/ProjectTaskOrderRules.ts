import type { Priority, Task } from '@/lib/types/project';

/** 'default': cards someone placed, then by date, priority and title. 'manual': the board's own order, as on the website. */
export type TaskSortBy = 'default' | 'manual' | 'dueDate' | 'priority' | 'title' | 'newest';
export const TASK_SORTS: readonly { value: TaskSortBy; label: string; detail?: string }[] = [
  { value: 'default', label: 'Automatic', detail: 'Most pressing first' }, { value: 'manual', label: 'Manual', detail: 'The order on the board' },
  { value: 'dueDate', label: 'Due date' }, { value: 'priority', label: 'Priority' }, { value: 'title', label: 'Title' }, { value: 'newest', label: 'Newest first' },
];

type OrderedTask = Pick<Task, 'order' | 'createdAt'>;
const STEP = 60_000;
const PRIORITY_RANK: { [priority in Priority]: number } = { urgent: 0, high: 1, medium: 2, low: 3 };

/**
 * Board order, lowest first (website lib/projects/ProjectTaskOrderRules.ts; keep the two in step). A task nobody has
 * placed yet counts as minus its creation time, so new tasks come first and a placed task can sit between unplaced ones.
 */
export class ProjectTaskOrderRules {
  public valueOf(task: OrderedTask): number {
    return typeof task.order === 'number' ? task.order : -this.createdMs(task);
  }

  /** The order that puts a task between two neighbours; leave one out at either end, both in an empty column. */
  public between(before: OrderedTask | undefined, after: OrderedTask | undefined, now: number = Date.now()): number {
    if (before && after) return (this.valueOf(before) + this.valueOf(after)) / 2;
    if (after) return this.valueOf(after) - STEP;
    if (before) return this.valueOf(before) + STEP;
    return -now;
  }

  /** Places for several new tasks, before everything nobody has placed and in the order given. */
  public ordersForNew(count: number, now: number = Date.now()): number[] {
    return Array.from({ length: count }, (_, index) => (index - count) * 1000 - now);
  }

  public manual(tasks: readonly Task[]): Task[] {
    return [...tasks].sort((first, second) => this.valueOf(first) - this.valueOf(second));
  }

  /** Tasks without a date stay last; ties follow the board order. */
  public sort(tasks: readonly Task[], sortBy: Exclude<TaskSortBy, 'default'>): Task[] {
    const ordered = this.manual(tasks);
    if (sortBy === 'manual') return ordered;
    return ordered.sort((first, second) => {
      if (sortBy === 'dueDate') return !first.dueDate || !second.dueDate ? Number(!first.dueDate) - Number(!second.dueDate) : first.dueDate.localeCompare(second.dueDate);
      if (sortBy === 'priority') return PRIORITY_RANK[first.priority] - PRIORITY_RANK[second.priority];
      if (sortBy === 'title') return first.title.localeCompare(second.title);
      return this.createdMs(second) - this.createdMs(first);
    });
  }

  private createdMs(task: Pick<Task, 'createdAt'>): number {
    return Date.parse(task.createdAt) || 0;
  }
}

export const projectTaskOrderRules = new ProjectTaskOrderRules();
