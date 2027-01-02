import { auth } from '@/lib/firebaseConfig';
import { settleAll } from '@/lib/utils/settleAll';
import { projectService, type ProjectService } from './ProjectService';
import {
  applyBulkPatch, applySubTaskAdded, applySubTaskRemoved, applySubTaskUpdate, applyTaskUpdate, projectTaskOverlay, type ProjectTaskOverlay,
} from './ProjectTaskOverlay';
import { projectWorkService, type ProjectWorkService } from './ProjectWorkService';
import type { BulkTaskPatch, BulkTaskResult } from '@/lib/types/projectWork';
import type { FullTaskInput, PickedTaskFile, ProjectRecord, QuickTaskInput, SubTask, SubTaskUpdate, Task, TaskFieldUpdate, TeamMember } from '@/lib/types/project';

type TaskSource = Pick<ProjectService, 'updateTask' | 'addSubTask' | 'updateSubTask' | 'deleteSubTask' | 'archiveTask' | 'restoreTask' | 'deleteTask' | 'createFullTask' | 'defaultAssignee'>;
/** `taskId` (projectService.newTaskId) keeps a form's retries one task even when the fields were changed in between. */
export type CreateOptions = { taskId?: string; files?: PickedTaskFile[]; onUploaded?: () => void };
const RESTORES_AT_ONCE = 5;
type BulkSource = Pick<ProjectWorkService, 'bulkUpdate' | 'bulkArchive' | 'once'>;

/**
 * Task changes that show at once. Each one is put on top of the live list (ProjectTaskOverlay), saved, and taken back
 * if saving fails; the promise then rejects so the caller can say why. Every list of the project's tasks updates.
 */
export class ProjectTaskActionService {
  public constructor(
    private readonly source: TaskSource = projectService,
    private readonly work: BulkSource = projectWorkService,
    private readonly overlay: ProjectTaskOverlay = projectTaskOverlay,
  ) {}

  /** Pass expectedVersion only for a change worked out from what the screen shows (such as dependencies). */
  public async update(projectId: string, taskId: string, updates: TaskFieldUpdate, expectedVersion?: number): Promise<void> {
    const now = this.now();
    await this.optimistic(projectId, taskId, (task) => applyTaskUpdate(task, updates, now), () => this.source.updateTask(projectId, taskId, updates, expectedVersion));
  }

  public async addSubTask(projectId: string, taskId: string, title: string, extra: Pick<SubTaskUpdate, 'assignee' | 'dueDate'> = {}): Promise<void> {
    const now = this.now();
    await this.optimistic(projectId, taskId, (task) => applySubTaskAdded(task, title, now, extra), () => this.source.addSubTask(projectId, taskId, title, extra));
  }

  public async updateSubTask(projectId: string, taskId: string, subTaskId: string, updates: SubTaskUpdate): Promise<void> {
    await this.optimistic(projectId, taskId, (task) => applySubTaskUpdate(task, subTaskId, updates), () => this.source.updateSubTask(projectId, taskId, subTaskId, updates));
  }

  public async deleteSubTask(projectId: string, taskId: string, subTaskId: string): Promise<void> {
    await this.optimistic(projectId, taskId, (task) => applySubTaskRemoved(task, subTaskId), () => this.source.deleteSubTask(projectId, taskId, subTaskId));
  }

  /** Resolves to the archived task's version, for bulkRestore (Undo). */
  public async archive(projectId: string, taskId: string): Promise<number> {
    return await this.removing(projectId, taskId, () => this.source.archiveTask(projectId, taskId));
  }

  public async delete(projectId: string, taskId: string): Promise<void> {
    await this.removing(projectId, taskId, () => this.source.deleteTask(projectId, taskId));
  }

  /**
   * Adds a task from a title and shows it before it is saved. Everything else is optional; with nobody picked it goes
   * to projectService.defaultAssignee, so show that person where the task is typed. Resolves to the saved task's ID.
   * The same input sent again after a lost answer is the same task.
   */
  public async quickCreate(project: ProjectRecord, members: readonly TeamMember[], input: QuickTaskInput, options: CreateOptions = {}): Promise<string> {
    const { fields, subTasks } = this.quickFields(project, members, input);
    if (!fields.title) throw new Error('Enter a task title.');
    const create = async (taskId: string): Promise<string> => {
      const pending = this.overlay.create(project.id, this.pendingTask(taskId, fields, subTasks));
      try {
        await this.source.createFullTask(project, [...members], taskId, fields, options.files ?? [], subTasks, options.onUploaded);
        pending.confirm();
        return taskId;
      } catch (error: unknown) {
        pending.revert();
        throw error;
      }
    };
    return options.taskId ? await create(options.taskId) : await this.work.once(['quick_create', project.id, fields, subTasks], create);
  }

  /** The same change for many tasks. Tasks that were refused go back; their results say why. */
  public async bulkUpdate(projectId: string, tasks: readonly Task[], patch: BulkTaskPatch): Promise<BulkTaskResult[]> {
    const now = this.now();
    const pending = new Map(tasks.map((task) => [task.id, this.overlay.change(projectId, task.id, (current) => applyBulkPatch(current, patch, now))]));
    try {
      const results = await this.work.bulkUpdate(projectId, this.versions(tasks), patch);
      results.forEach((result) => {
        if (result.ok) pending.get(result.taskId)?.confirm(result.version);
        else pending.get(result.taskId)?.revert();
      });
      return results;
    } catch (error: unknown) {
      pending.forEach((change) => change.revert());
      throw error;
    }
  }

  public async bulkArchive(projectId: string, tasks: readonly Task[]): Promise<BulkTaskResult[]> {
    const pending = new Map(tasks.map((task) => [task.id, this.overlay.remove(projectId, task.id)]));
    try {
      const results = await this.work.bulkArchive(projectId, this.versions(tasks));
      results.forEach((result) => { if (!result.ok) pending.get(result.taskId)?.revert(); });
      return results;
    } catch (error: unknown) {
      pending.forEach((change) => change.revert());
      throw error;
    }
  }

  /** Brings archived tasks back (Undo). Pass the versions the archiving answered with. Resolves to how many could not be restored. */
  public async bulkRestore(projectId: string, archived: readonly Pick<BulkTaskResult, 'taskId' | 'version'>[]): Promise<number> {
    // A few at a time: each one also changes the project's totals, and too many at once would refuse each other.
    const outcomes: PromiseSettledResult<void>[] = [];
    for (let start = 0; start < archived.length; start += RESTORES_AT_ONCE) {
      outcomes.push(...await settleAll(archived.slice(start, start + RESTORES_AT_ONCE).map(({ taskId, version }) => this.source.restoreTask(projectId, taskId, version))));
    }
    this.overlay.unhide(projectId, archived.filter((_, index) => outcomes[index].status === 'fulfilled').map(({ taskId }) => taskId));
    return outcomes.filter((outcome) => outcome.status === 'rejected').length;
  }

  private async optimistic(projectId: string, taskId: string, change: (task: Task) => Task, save: () => Promise<number>): Promise<void> {
    const pending = this.overlay.change(projectId, taskId, change);
    try {
      pending.confirm(await save());
    } catch (error: unknown) {
      pending.revert();
      throw error;
    }
  }

  private async removing<TResult>(projectId: string, taskId: string, save: () => Promise<TResult>): Promise<TResult> {
    const pending = this.overlay.remove(projectId, taskId);
    try {
      return await save();
    } catch (error: unknown) {
      pending.revert();
      throw error;
    }
  }

  private quickFields(project: ProjectRecord, members: readonly TeamMember[], input: QuickTaskInput): { fields: FullTaskInput; subTasks: { title: string }[] } {
    const { subTasks = [], ...given } = input;
    const picked = [...new Set([given.assignee ?? '', ...(given.assignees ?? [])].filter(Boolean))];
    const lead = picked.length === 0 && !given.assignedToAll ? this.source.defaultAssignee(project, members) : '';
    const assignees = lead ? [lead] : picked;
    return {
      subTasks,
      fields: {
        description: '', status: 'todo', priority: 'medium', assignedToAll: false, startDate: '', dueDate: '', estimatedTime: 0, tags: [], dependencies: [], milestoneId: '',
        ...given, title: input.title.trim(), assignee: assignees[0] ?? '', assignees,
      },
    };
  }

  /** What the lists show until the server's copy arrives. */
  private pendingTask(taskId: string, fields: FullTaskInput, subTasks: { title: string }[]): Task {
    const now = this.now();
    const items = subTasks.map((subTask, index): SubTask => ({ id: `pending_${index}`, title: subTask.title, completed: false, createdAt: now }));
    return {
      ...fields, id: taskId, createdBy: auth.currentUser?.uid ?? '', subTasks: items, comments: [], attachments: [], timeEntries: [], auditLog: [],
      progress: fields.status === 'done' ? 100 : 0, completedAt: fields.status === 'done' ? now : null, createdAt: now, updatedAt: now, version: 0,
    };
  }

  private versions(tasks: readonly Task[]): { taskId: string; version: number }[] {
    return tasks.map((task) => ({ taskId: task.id, version: task.version ?? 0 }));
  }

  private now(): string { return new Date().toISOString(); }
}

export const projectTaskActionService = new ProjectTaskActionService();
