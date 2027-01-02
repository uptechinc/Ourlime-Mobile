import type { BulkTaskPatch } from '@/lib/types/projectWork';
import type { SubTask, SubTaskUpdate, Task, TaskFieldUpdate } from '@/lib/types/project';

type TaskChange = (task: Task) => Task;
type PendingChange = { id: number; taskId: string; change: TaskChange; confirmedVersion: number | null };
type PendingCreation = { task: Task; confirmed: boolean };
type ProjectChanges = { changes: PendingChange[]; created: Map<string, PendingCreation>; removed: Set<string>; listeners: Set<() => void> };

const PENDING_SUBTASK = 'pending_';
const dateText = (value: string | null | undefined): string => value ?? '';

/** The task as it will look once the server has saved these fields (same side effects as TaskMutationService). */
export function applyTaskUpdate(task: Task, updates: TaskFieldUpdate, now: string): Task {
  const next: Task = { ...task, ...updates };
  if (updates.status === undefined) return next;
  if (updates.status !== task.status) {
    // The fixed status moved without naming one of the project's own: the server clears the old one.
    if (updates.statusId === undefined) next.statusId = undefined;
    next.completedAt = updates.status === 'done' ? now : null;
  }
  return withProgress(next);
}

/** One task after a bulk change (ProjectWorkBulkService): lists are added to or taken from what the task has. */
export function applyBulkPatch(task: Task, patch: BulkTaskPatch, now: string): Task {
  const { addAssignees = [], removeAssignees = [], addTags = [], startDate, dueDate, ...fields } = patch;
  const updates: TaskFieldUpdate = { ...fields };
  if (startDate !== undefined) updates.startDate = dateText(startDate);
  if (dueDate !== undefined) updates.dueDate = dateText(dueDate);
  if (addAssignees.length > 0 || removeAssignees.length > 0) {
    const people = [...new Set([task.assignee, ...(task.assignees ?? []), ...addAssignees].filter(Boolean))].filter((id) => !removeAssignees.includes(id));
    updates.assignees = people;
    updates.assignee = people[0] ?? '';
    if (addAssignees.length > 0) updates.assignedToAll = false;
  }
  if (addTags.length > 0) updates.tags = [...new Set([...task.tags, ...addTags])];
  return applyTaskUpdate(task, updates, now);
}

export function applySubTaskUpdate(task: Task, subTaskId: string, updates: SubTaskUpdate): Task {
  return withSubTasks(task, task.subTasks.map((subTask) => (subTask.id === subTaskId ? { ...subTask, ...updates } : subTask)));
}

export function applySubTaskAdded(task: Task, title: string, now: string, extra: Pick<SubTask, 'assignee' | 'dueDate'> = {}): Task {
  return withSubTasks(task, [...task.subTasks, { id: `${PENDING_SUBTASK}${now}_${task.subTasks.length}`, title, completed: false, createdAt: now, ...extra }]);
}

export function applySubTaskRemoved(task: Task, subTaskId: string): Task {
  return withSubTasks(task, task.subTasks.filter((subTask) => subTask.id !== subTaskId));
}

/** True for an item that is still being saved: the server has not given it an ID yet, so it cannot be changed. */
export const isPendingSubTask = (subTask: Pick<SubTask, 'id'>): boolean => subTask.id.startsWith(PENDING_SUBTASK);

const withSubTasks = (task: Task, subTasks: SubTask[]): Task => withProgress({ ...task, subTasks });

/** A done task is at 100; any other follows its checklist, or 0 without one (TaskSubtaskService.progress). */
function withProgress(task: Task): Task {
  const done = task.subTasks.filter((subTask) => subTask.completed).length;
  return { ...task, progress: task.status === 'done' ? 100 : task.subTasks.length > 0 ? Math.round((done / task.subTasks.length) * 100) : 0 };
}

/**
 * Changes this person made that the live task list does not show yet. A change is shown at once, stays until the list
 * carries the version the server saved it as, and disappears if saving fails. Memory only, no Firebase.
 */
export class ProjectTaskOverlay {
  private readonly projects = new Map<string, ProjectChanges>();
  private nextId = 1;

  public change(projectId: string, taskId: string, change: TaskChange): { confirm: (version: number) => void; revert: () => void } {
    const project = this.project(projectId);
    const pending: PendingChange = { id: this.nextId++, taskId, change, confirmedVersion: null };
    project.changes.push(pending);
    this.notify(project);
    return {
      confirm: (version) => { pending.confirmedVersion = version; this.notify(project); },
      revert: () => {
        project.changes = project.changes.filter((entry) => entry.id !== pending.id);
        this.notify(project);
      },
    };
  }

  public create(projectId: string, task: Task): { confirm: () => void; revert: () => void } {
    const project = this.project(projectId);
    const creation: PendingCreation = { task, confirmed: false };
    project.created.set(task.id, creation);
    this.notify(project);
    return {
      confirm: () => { creation.confirmed = true; },
      revert: () => { project.created.delete(task.id); this.notify(project); },
    };
  }

  /** Hides a task that is being archived or deleted. */
  public remove(projectId: string, taskId: string): { revert: () => void } {
    const project = this.project(projectId);
    project.removed.add(taskId);
    this.notify(project);
    return { revert: () => { project.removed.delete(taskId); this.notify(project); } };
  }

  /** Shows tasks again that were archived here, once they are restored. */
  public unhide(projectId: string, taskIds: readonly string[]): void {
    const project = this.project(projectId);
    taskIds.forEach((taskId) => project.removed.delete(taskId));
    this.notify(project);
  }

  /** The live tasks with the unsaved changes on top. Changes the list has caught up with are forgotten. */
  public apply(projectId: string, tasks: readonly Task[]): Task[] {
    const project = this.projects.get(projectId);
    if (!project) return [...tasks];
    const versions = new Map(tasks.map((task) => [task.id, task.version ?? 0]));
    project.changes = project.changes.filter((entry) => entry.confirmedVersion === null || (versions.get(entry.taskId) ?? 0) < entry.confirmedVersion);
    for (const [taskId, creation] of project.created) if (creation.confirmed && versions.has(taskId)) project.created.delete(taskId);
    for (const taskId of project.removed) if (!versions.has(taskId)) project.removed.delete(taskId);
    const added = [...project.created.values()].filter((creation) => !versions.has(creation.task.id)).map((creation) => creation.task);
    return [...tasks, ...added].filter((task) => !project.removed.has(task.id)).map((task) => this.changed(project, task));
  }

  public subscribe(projectId: string, listener: () => void): () => void {
    const project = this.project(projectId);
    project.listeners.add(listener);
    return () => { project.listeners.delete(listener); };
  }

  private changed(project: ProjectChanges, task: Task): Task {
    return project.changes.reduce((current, entry) => {
      if (entry.taskId !== task.id) return current;
      const next = entry.change(current);
      // The next save starts from the version the server confirmed, not from the older one the list still has.
      return entry.confirmedVersion === null ? next : { ...next, version: Math.max(next.version ?? 0, entry.confirmedVersion) };
    }, task);
  }

  private project(projectId: string): ProjectChanges {
    const existing = this.projects.get(projectId);
    if (existing) return existing;
    const created: ProjectChanges = { changes: [], created: new Map(), removed: new Set(), listeners: new Set() };
    this.projects.set(projectId, created);
    return created;
  }

  private notify(project: ProjectChanges): void {
    [...project.listeners].forEach((listener) => listener());
  }
}

export const projectTaskOverlay = new ProjectTaskOverlay();
