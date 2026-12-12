/**
 * Task statuses (brief §6): todo, in-progress, blocked, done and cancelled. Stored values keep the existing
 * 'in-progress' spelling. No Firebase imports, so the website imports this file directly; the app keeps a copy in
 * Ourlime-Mobile/lib/services/ProjectTaskStatusRules.ts. Keep the two in step.
 *
 * Counting: a cancelled task is not work to do, so it is left out of the project's task total and progress; a blocked
 * task still counts as open work. Board columns map to these statuses, never to copies of tasks.
 */
export type ProjectTaskStatus = 'todo' | 'in-progress' | 'blocked' | 'done' | 'cancelled';

export const PROJECT_TASK_STATUSES: readonly ProjectTaskStatus[] = ['todo', 'in-progress', 'blocked', 'done', 'cancelled'];

export const PROJECT_TASK_STATUS_LABELS: { [status in ProjectTaskStatus]: string } = {
  todo: 'To do', 'in-progress': 'In progress', blocked: 'Blocked', done: 'Done', cancelled: 'Cancelled',
};

export class ProjectTaskStatusRules {
  public isStatus(value: unknown): value is ProjectTaskStatus {
    return typeof value === 'string' && (PROJECT_TASK_STATUSES as readonly string[]).includes(value);
  }

  /** A stored value read tolerantly: unknown or missing values are 'todo'; 'in_progress' is the same as 'in-progress'. */
  public read(value: unknown): ProjectTaskStatus {
    if (value === 'in_progress') return 'in-progress';
    return this.isStatus(value) ? value : 'todo';
  }

  /** Counts toward the project's task total (everything except cancelled work). */
  public counts(status: unknown): boolean {
    return this.read(status) !== 'cancelled';
  }

  /** Finished: done or cancelled. Finished tasks are never overdue and never block a dependent. */
  public closed(status: unknown): boolean {
    const read = this.read(status);
    return read === 'done' || read === 'cancelled';
  }

  public label(status: unknown): string {
    return PROJECT_TASK_STATUS_LABELS[this.read(status)];
  }
}

export const projectTaskStatusRules = new ProjectTaskStatusRules();
