import { useCallback, useEffect, useRef, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { describeGroupMessage } from '@/components/chat/group/conversation/conversationRules';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectService } from '@/lib/services/ProjectService';
import { projectTaskActionService } from '@/lib/services/ProjectTaskActionService';
import { projectWorkErrorMessage, projectWorkService } from '@/lib/services/ProjectWorkService';
import type { GroupMessage, GroupTaskLink } from '@/lib/types/groupChat';
import type { WorkProject } from '@/lib/types/projectWork';

export const TASK_TITLE_LENGTH = 200;
/** The most the server keeps of a project's or person's name on the card. */
const SHARED_NAME_LENGTH = 200;
const LAST_PROJECT_KEY = 'ourlime:group-chat-task-project:v1';

type TaskForm = { title: string; projectId: string; assigneeId: string; dueDate: string };

/** Making a project task out of a message (or a new one, with null). The writer is suggested when they are in the project. */
export function useMakeTask(message: GroupMessage | null, onCreated: (task: GroupTaskLink) => void) {
  const source = message ? describeGroupMessage(message) : '';
  const senderId = message?.senderId ?? '';
  const [form, setForm] = useState<TaskForm>(() => ({ title: source.split('\n')[0].slice(0, TASK_TITLE_LENGTH), projectId: '', assigneeId: '', dueDate: '' }));
  const [projects, setProjects] = useState<WorkProject[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  // One id for this form, so trying again after a lost answer is the same task.
  const taskIdRef = useRef<string | null>(null);

  const change = useCallback((updates: Partial<TaskForm>): void => { setSaveError(''); setForm((current) => ({ ...current, ...updates })); }, []);
  const chooseProject = useCallback((project: WorkProject | undefined): void => change({
    projectId: project?.projectId ?? '',
    assigneeId: senderId && project?.members.some((member) => member.userId === senderId && !member.pending) ? senderId : '',
  }), [change, senderId]);

  const load = useCallback(async (): Promise<void> => {
    setLoadError('');
    try {
      const [work, lastId] = await Promise.all([projectWorkService.myWork(), AsyncStorage.getItem(LAST_PROJECT_KEY).catch(() => null)]);
      const usable = work.projects.filter((project) => project.canCreate);
      setProjects(usable);
      chooseProject(usable.find((project) => project.projectId === lastId) ?? usable[0]);
    } catch (error: unknown) {
      console.error('[useMakeTask.load] Error:', error instanceof Error ? error.message : error);
      setLoadError(projectWorkErrorMessage(error, 'Your projects could not be loaded.'));
    }
  }, [chooseProject]);
  useEffect(() => { void load(); }, [load]);

  /** True when the task was made; otherwise `saveError` says why. */
  const save = async (): Promise<boolean> => {
    const title = form.title.trim();
    if (!title || !form.projectId || isSaving) return false;
    setIsSaving(true);
    setSaveError('');
    try {
      const { project, teamMembers } = await projectService.getProject(form.projectId);
      const workflow = projectInsightRules.workflowOf(project);
      const status = workflow.find((entry) => entry.category === 'todo') ?? workflow[0];
      taskIdRef.current ??= await projectService.newTaskId();
      const taskId = await projectTaskActionService.quickCreate(project, teamMembers, {
        title,
        description: source.includes('\n') || source.length > TASK_TITLE_LENGTH ? source : '',
        dueDate: form.dueDate,
        assignees: form.assigneeId ? [form.assigneeId] : [],
        ...projectInsightRules.statusChange(workflow, status),
      }, { taskId: taskIdRef.current });
      void AsyncStorage.setItem(LAST_PROJECT_KEY, form.projectId).catch(() => undefined);
      const assignee = projects?.find((entry) => entry.projectId === form.projectId)?.members.find((member) => member.userId === form.assigneeId);
      onCreated({
        projectId: form.projectId, taskId, title,
        projectName: project.name.slice(0, SHARED_NAME_LENGTH),
        ...(assignee ? { assigneeName: assignee.name.slice(0, SHARED_NAME_LENGTH) } : {}),
        ...(form.dueDate ? { dueDate: form.dueDate } : {}),
      });
      return true;
    } catch (error: unknown) {
      console.error('[useMakeTask.save] Error:', error instanceof Error ? error.message : error);
      setSaveError(projectWorkErrorMessage(error, 'The task was not saved. Try again.'));
      setIsSaving(false);
      return false;
    }
  };

  return { form, change, projects, project: projects?.find((entry) => entry.projectId === form.projectId), chooseProject, loadError, load, saveError, isSaving, save };
}
