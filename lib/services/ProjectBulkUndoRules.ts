import type { Task, TaskFieldUpdate } from '@/lib/types/project';
import type { BulkTaskPatch } from '@/lib/types/projectWork';
import { projectInsightRules } from './ProjectInsightRules';
import { projectTaskOrderRules } from './ProjectTaskOrderRules';

export type BulkUndo = {
  /** Tasks that go back with the same change, sent together. */
  groups: { taskIds: string[]; patch: BulkTaskPatch }[];
  /** Tasks a bulk change cannot restore (they were given to everyone). */
  single: { taskId: string; updates: TaskFieldUpdate }[];
};

/** What takes a change back, for one task or for several (website lib/projects/ProjectBulkUndoRules.ts). Pure. */
export class ProjectBulkUndoRules {
  /** `before` are the tasks as they were, without the ones the server refused to change. */
  public undoOf(before: readonly Task[], patch: BulkTaskPatch): BulkUndo {
    const groups = new Map<string, { taskIds: string[]; patch: BulkTaskPatch }>();
    const single: BulkUndo['single'] = [];
    const { addAssignees = [], removeAssignees = [] } = patch;
    const changesPeople = addAssignees.length > 0 || removeAssignees.length > 0;
    before.forEach((task) => {
      if (changesPeople && task.assignedToAll) { single.push({ taskId: task.id, updates: this.peopleOf(task) }); return; }
      const assignees = projectInsightRules.assigneesOf(task);
      const inverse: BulkTaskPatch = {
        ...(patch.status !== undefined ? { status: task.status, statusId: task.statusId ?? '' } : {}),
        ...(patch.priority !== undefined ? { priority: task.priority } : {}),
        ...(patch.startDate !== undefined ? { startDate: task.startDate || null } : {}),
        ...(patch.dueDate !== undefined ? { dueDate: task.dueDate || null } : {}),
        ...(patch.milestoneId !== undefined ? { milestoneId: task.milestoneId ?? '' } : {}),
      };
      const added = addAssignees.filter((userId) => !assignees.includes(userId));
      const removed = removeAssignees.filter((userId) => assignees.includes(userId));
      if (added.length > 0) inverse.removeAssignees = added;
      if (removed.length > 0) inverse.addAssignees = removed;
      if (Object.keys(inverse).length === 0) return;
      const key = JSON.stringify(inverse);
      const group = groups.get(key);
      if (group) group.taskIds.push(task.id); else groups.set(key, { taskIds: [task.id], patch: inverse });
    });
    return { groups: [...groups.values()], single };
  }

  /** The values one task had, for the fields a change touches. */
  public before(task: Task, updates: TaskFieldUpdate): TaskFieldUpdate {
    return {
      ...(updates.status !== undefined ? { status: task.status, statusId: task.statusId ?? '' } : {}),
      ...(updates.priority !== undefined ? { priority: task.priority } : {}),
      ...(updates.startDate !== undefined ? { startDate: task.startDate ?? '' } : {}),
      ...(updates.dueDate !== undefined ? { dueDate: task.dueDate } : {}),
      ...(updates.milestoneId !== undefined ? { milestoneId: task.milestoneId ?? '' } : {}),
      ...(updates.assignees !== undefined || updates.assignedToAll !== undefined ? this.peopleOf(task) : {}),
      ...(updates.estimatedTime !== undefined ? { estimatedTime: task.estimatedTime } : {}),
      ...(updates.tags !== undefined ? { tags: task.tags } : {}),
      ...(updates.recurrence !== undefined ? { recurrence: task.recurrence ?? null } : {}),
      ...(updates.order !== undefined ? { order: projectTaskOrderRules.valueOf(task) } : {}),
    };
  }

  private peopleOf(task: Task): TaskFieldUpdate {
    const assignees = [...new Set([task.assignee, ...(task.assignees ?? [])].filter(Boolean))];
    return { assignee: assignees[0] ?? '', assignees, assignedToAll: task.assignedToAll === true };
  }
}

export const projectBulkUndoRules = new ProjectBulkUndoRules();
