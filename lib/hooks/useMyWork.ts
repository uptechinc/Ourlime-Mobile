import { useCallback, useSyncExternalStore } from 'react';
import { useFocusEffect } from 'expo-router';
import { toast } from 'sonner-native';
import { showUndoToast } from '@/components/ui/UndoToast';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectMyWorkRules } from '@/lib/services/ProjectMyWorkRules';
import { projectMyWorkService, type MyWorkState } from '@/lib/services/ProjectMyWorkService';
import { projectQuickDateRules } from '@/lib/services/ProjectQuickDateRules';
import { projectService } from '@/lib/services/ProjectService';
import { projectTaskActionService } from '@/lib/services/ProjectTaskActionService';
import { projectWorkErrorMessage, projectWorkService } from '@/lib/services/ProjectWorkService';
import type { ProjectReminder, ProjectStatus, WorkProject, WorkTask } from '@/lib/types/projectWork';

/** `taskId` stays the same while one task is being typed, so sending it again after a lost answer adds it once. */
export type MyWorkDraft = { taskId: string; project: WorkProject; title: string; dueDate: string; assignees: string[] };
export type MyWorkActions = {
  refresh: () => Promise<void>;
  finish: (task: WorkTask) => Promise<void>;
  reopen: (task: WorkTask) => Promise<void>;
  /** 'YYYY-MM-DD', or '' for no date. */
  reschedule: (task: WorkTask, dueDate: string) => Promise<void>;
  /** True when the task was saved. */
  add: (draft: MyWorkDraft) => Promise<boolean>;
  showReminder: (reminder: ProjectReminder) => void;
  /** A repeating reminder moves on to its next time. */
  finishReminder: (reminder: ProjectReminder) => Promise<void>;
  stopRepeating: (reminder: ProjectReminder) => Promise<void>;
  snoozeReminder: (reminder: ProjectReminder, remindAt: number) => Promise<void>;
  deleteReminder: (reminder: ProjectReminder) => Promise<void>;
};

/** How soon a reminder comes again when it is brought back after its time. */
const UNDO_DELAY_MS = 5 * 60_000;
const projectOf = (task: WorkTask): WorkProject | undefined => projectMyWorkService.getState().work?.projects.find((project) => project.projectId === task.projectId);

/** My tasks and reminders across projects, read again whenever the screen comes back. */
export function useMyWork(userId: string): MyWorkState & MyWorkActions {
  const state = useSyncExternalStore(projectMyWorkService.subscribe, projectMyWorkService.getState);
  useFocusEffect(useCallback(() => { void projectMyWorkService.open(userId); }, [userId]));

  const setStatus = useCallback(async (task: WorkTask, status: ProjectStatus): Promise<boolean> => {
    const now = new Date().toISOString();
    try {
      await projectMyWorkService.change(
        (work) => projectMyWorkRules.withStatus(work, task, status, userId, now),
        () => projectTaskActionService.update(task.projectId, task.taskId, projectInsightRules.statusChange(projectOf(task)?.workflow ?? [], status)),
      );
      // Finishing it made the next one; opening it again can have taken that away.
      if (task.repeats) void projectMyWorkService.refresh();
      return true;
    } catch (error: unknown) {
      toast.error(projectWorkErrorMessage(error, `"${task.title}" could not be changed.`));
      return false;
    }
  }, [userId]);

  const finish = useCallback(async (task: WorkTask): Promise<void> => {
    const before = projectMyWorkRules.statusOf(projectOf(task), task);
    if (!await setStatus(task, projectMyWorkRules.targetStatus(projectOf(task), 'done'))) return;
    showUndoToast('Finished', () => void setStatus(task, before), task.title);
  }, [setStatus]);
  const reopen = useCallback(async (task: WorkTask): Promise<void> => {
    if (await setStatus(task, projectMyWorkRules.targetStatus(projectOf(task), 'todo'))) toast.success('Reopened', { description: task.title });
  }, [setStatus]);

  const saveDueDate = useCallback(async (task: WorkTask, dueDate: string): Promise<boolean> => {
    try {
      await projectMyWorkService.change((work) => projectMyWorkRules.withDueDate(work, task, dueDate || null), () => projectTaskActionService.update(task.projectId, task.taskId, { dueDate }));
      return true;
    } catch (error: unknown) {
      toast.error(projectWorkErrorMessage(error, `The date of "${task.title}" was not changed.`));
      return false;
    }
  }, []);
  const reschedule = useCallback(async (task: WorkTask, dueDate: string): Promise<void> => {
    if (await saveDueDate(task, dueDate)) showUndoToast(dueDate ? `Due ${projectInsightRules.shortDate(dueDate)}` : 'Due date removed', () => void saveDueDate(task, task.dueDate ?? ''), task.title);
  }, [saveDueDate]);

  const add = useCallback(async ({ taskId, project, title, dueDate, assignees }: MyWorkDraft): Promise<boolean> => {
    const status = projectMyWorkRules.targetStatus(project, 'todo');
    const task: WorkTask = {
      projectId: project.projectId, projectName: project.name, projectColor: project.color, taskId, title, status: status.category, statusName: status.name, statusColor: status.color,
      priority: 'medium', startDate: null, dueDate: dueDate || null, completedAt: null, assignees, assignedToAll: false, createdBy: userId, version: 0, canEdit: true, subtasksDone: 0, subtasksTotal: 0,
    };
    try {
      await projectMyWorkService.change((work) => projectMyWorkRules.withTask(work, task, userId), async () => {
        const record = projectService.getCachedProject(project.projectId) ?? (await projectService.getProject(project.projectId)).project;
        await projectTaskActionService.quickCreate(record, [], { title, dueDate, assignees }, { taskId });
      });
      return true;
    } catch (error: unknown) {
      toast.error(projectWorkErrorMessage(error, 'The task was not added.'));
      return false;
    }
  }, [userId]);

  const showReminder = useCallback((reminder: ProjectReminder): void => {
    // The list holds what this person is reminded about; one they set for someone else shows on its task.
    if (reminder.userId === userId) projectMyWorkService.keep((work) => projectMyWorkRules.withReminder(work, reminder));
  }, [userId]);
  /** True when the change was saved. */
  const changeReminder = useCallback(async (reminder: ProjectReminder, next: ProjectReminder | null, save: () => Promise<void>): Promise<boolean> => {
    try {
      await projectMyWorkService.change((work) => (next ? projectMyWorkRules.withReminder(work, next) : projectMyWorkRules.withoutReminder(work, reminder.id)), save);
      return true;
    } catch (error: unknown) {
      toast.error(projectWorkErrorMessage(error, 'The reminder could not be changed.'));
      return false;
    }
  }, []);
  /** Puts a reminder back at its time, or a few minutes from now when that has passed. */
  const restoreReminder = useCallback(async (reminder: ProjectReminder, isEnded: boolean): Promise<void> => {
    const remindAt = Math.max(reminder.remindAt, Date.now() + UNDO_DELAY_MS);
    const { id, title, note, projectId, taskId, repeat, userId: remindedId } = reminder;
    await changeReminder(reminder, { ...reminder, remindAt, status: 'scheduled' }, async () => {
      if (isEnded) await projectWorkService.saveReminder({ id, title, note, projectId, taskId, repeat, userId: remindedId, remindAt });
      else await projectWorkService.snoozeReminder(id, remindAt);
    });
  }, [changeReminder]);
  const finishReminder = useCallback(async (reminder: ProjectReminder): Promise<void> => {
    let nextAt: number | null = null;
    if (!await changeReminder(reminder, null, async () => { nextAt = await projectWorkService.finishReminder(reminder.id, reminder.repeat === 'none' ? undefined : reminder.remindAt); })) return;
    // Set while saving, which the compiler cannot see.
    const next = nextAt as number | null;
    if (next !== null) {
      projectMyWorkService.keep((work) => projectMyWorkRules.withReminder(work, { ...reminder, remindAt: next, status: 'scheduled' }));
      showUndoToast('Reminder done', () => void restoreReminder(reminder, false), `Next: ${projectQuickDateRules.timeLabel(next)}`);
    } else if (reminder.createdBy === userId) showUndoToast('Reminder done', () => void restoreReminder(reminder, true), reminder.title);
    // Only the person who made it could bring it back.
    else toast.success('Reminder done');
  }, [changeReminder, restoreReminder, userId]);

  return {
    ...state,
    refresh: useCallback(() => projectMyWorkService.refresh(), []),
    finish, reopen, reschedule, add, showReminder, finishReminder,
    stopRepeating: useCallback(async (reminder) => { if (await changeReminder(reminder, null, async () => { await projectWorkService.finishReminder(reminder.id); })) toast.success('The reminder will not repeat again'); }, [changeReminder]),
    snoozeReminder: useCallback(async (reminder, remindAt) => { if (await changeReminder(reminder, { ...reminder, remindAt, status: 'scheduled' }, () => projectWorkService.snoozeReminder(reminder.id, remindAt))) toast.success(`Reminding you ${projectQuickDateRules.timeLabel(remindAt)}`); }, [changeReminder]),
    deleteReminder: useCallback(async (reminder) => { if (await changeReminder(reminder, null, () => projectWorkService.deleteReminder(reminder.id))) toast.success('Reminder deleted'); }, [changeReminder]),
  };
}
