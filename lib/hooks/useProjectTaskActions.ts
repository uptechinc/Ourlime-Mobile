import { useMemo } from 'react';
import { toast } from 'sonner-native';
import { projectTaskActionService } from '@/lib/services/ProjectTaskActionService';
import { projectWorkErrorMessage } from '@/lib/services/ProjectWorkService';
import type { BulkTaskPatch, BulkTaskResult } from '@/lib/types/projectWork';
import type { ProjectRecord, QuickTaskInput, SubTaskUpdate, Task, TaskFieldUpdate, TeamMember } from '@/lib/types/project';

export type ProjectTaskActions = {
  /** Every change shows at once; false means it was taken back and a toast said why. */
  update: (task: Pick<Task, 'id'>, updates: TaskFieldUpdate, expectedVersion?: number) => Promise<boolean>;
  addSubTask: (task: Pick<Task, 'id'>, title: string, extra?: Pick<SubTaskUpdate, 'assignee' | 'dueDate'>) => Promise<boolean>;
  updateSubTask: (task: Pick<Task, 'id'>, subTaskId: string, updates: SubTaskUpdate) => Promise<boolean>;
  deleteSubTask: (task: Pick<Task, 'id'>, subTaskId: string) => Promise<boolean>;
  archive: (task: Pick<Task, 'id'>) => Promise<boolean>;
  remove: (task: Pick<Task, 'id'>) => Promise<boolean>;
  /** The new task's ID, or null when it was not saved (keep the typed title). */
  quickCreate: (input: QuickTaskInput) => Promise<string | null>;
  /** Null when nothing was saved. Refused tasks are named in one toast and stay as they were. */
  bulkUpdate: (tasks: readonly Task[], patch: BulkTaskPatch) => Promise<BulkTaskResult[] | null>;
  bulkArchive: (tasks: readonly Task[]) => Promise<BulkTaskResult[] | null>;
};

function reportRefused(results: BulkTaskResult[]): BulkTaskResult[] {
  const refused = results.filter((result) => !result.ok);
  if (refused.length > 0) toast.error(`${refused.length} of ${results.length} tasks could not be changed. ${refused[0].error}`);
  return results;
}

/** Task changes for one project, shown at once and taken back with a toast when saving fails. */
export function useProjectTaskActions(project: ProjectRecord, members: readonly TeamMember[]): ProjectTaskActions {
  return useMemo(() => {
    const attempt = async <TResult>(name: string, action: () => Promise<TResult>): Promise<TResult | null> => {
      try {
        return await action();
      } catch (error: unknown) {
        console.warn(`[useProjectTaskActions.${name}] Error:`, error instanceof Error ? error.message : 'not saved');
        toast.error(projectWorkErrorMessage(error, 'That change was not saved. Try again.'));
        return null;
      }
    };
    const saved = async (name: string, action: () => Promise<void>): Promise<boolean> => (await attempt(name, async () => { await action(); return true; })) === true;
    return {
      update: (task, updates, expectedVersion) => saved('update', () => projectTaskActionService.update(project.id, task.id, updates, expectedVersion)),
      addSubTask: (task, title, extra) => saved('addSubTask', () => projectTaskActionService.addSubTask(project.id, task.id, title, extra)),
      updateSubTask: (task, subTaskId, updates) => saved('updateSubTask', () => projectTaskActionService.updateSubTask(project.id, task.id, subTaskId, updates)),
      deleteSubTask: (task, subTaskId) => saved('deleteSubTask', () => projectTaskActionService.deleteSubTask(project.id, task.id, subTaskId)),
      archive: (task) => saved('archive', () => projectTaskActionService.archive(project.id, task.id)),
      remove: (task) => saved('remove', () => projectTaskActionService.delete(project.id, task.id)),
      quickCreate: (input) => attempt('quickCreate', () => projectTaskActionService.quickCreate(project, members, input)),
      bulkUpdate: (tasks, patch) => attempt('bulkUpdate', async () => reportRefused(await projectTaskActionService.bulkUpdate(project.id, tasks, patch))),
      bulkArchive: (tasks) => attempt('bulkArchive', async () => reportRefused(await projectTaskActionService.bulkArchive(project.id, tasks))),
    };
  }, [members, project]);
}
