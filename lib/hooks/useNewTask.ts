import { useRef, useState } from 'react';
import { toast } from 'sonner-native';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectService } from '@/lib/services/ProjectService';
import { projectTaskActionService } from '@/lib/services/ProjectTaskActionService';
import { projectWorkErrorMessage } from '@/lib/services/ProjectWorkService';
import type { PickedTaskFile, Priority, ProjectRecord, RecurrenceRule, TaskTemplate, TeamMember } from '@/lib/types/project';

export type NewTaskValues = {
  title: string;
  description: string;
  /** ID in the project's workflow. */
  statusId: string;
  priority: Priority;
  assignees: string[];
  assignedToAll: boolean;
  startDate: string;
  dueDate: string;
  milestoneId: string;
  estimatedTime: number;
  tags: string[];
  dependencies: string[];
  recurrence: RecurrenceRule | null;
  files: PickedTaskFile[];
  templateId: string;
  isSavedAsTemplate: boolean;
};
type NewTaskInput = { project: ProjectRecord; members: TeamMember[]; currentUserId: string; onCreated: () => void };

const emptyValues = (currentUserId: string): NewTaskValues => ({
  title: '', description: '', statusId: '', priority: 'medium', assignees: [currentUserId], assignedToAll: false, startDate: '', dueDate: '', milestoneId: '',
  estimatedTime: 0, tags: [], dependencies: [], recurrence: null, files: [], templateId: '', isSavedAsTemplate: false,
});

/** The New task form. What was typed stays until the task is saved, also when the sheet is closed. */
export function useNewTask({ project, members, currentUserId, onCreated }: NewTaskInput) {
  const [values, setValues] = useState<NewTaskValues>(() => emptyValues(currentUserId));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [uploaded, setUploaded] = useState(0);
  const savingRef = useRef(false);
  // One ID per form, so a retry after a dropped connection is the same task.
  const taskIdRef = useRef<string | null>(null);

  const change = (updates: Partial<NewTaskValues>): void => { setError(''); setValues((current) => ({ ...current, ...updates })); };

  const applyTemplate = (template: TaskTemplate): void => change({
    templateId: template.id, title: template.name, description: template.description, priority: template.priority, estimatedTime: template.estimatedTime || 0, tags: [...template.tags],
    assignees: template.assignees.length > 0 ? [...template.assignees] : template.assignee ? [template.assignee] : [], assignedToAll: template.assignedToAll,
  });

  const saveTemplate = async (title: string): Promise<void> => {
    try {
      await projectService.saveTaskTemplate(project.id, {
        name: title, description: values.description.trim(), priority: values.priority, assignee: values.assignees[0] ?? '', assignees: values.assignees, assignedToAll: values.assignedToAll,
        dueDate: values.dueDate, estimatedTime: values.estimatedTime, tags: values.tags, subTasks: [],
      });
    } catch (cause: unknown) {
      console.warn('[useNewTask.saveTemplate] Error:', cause instanceof Error ? cause.message : 'template not saved');
      toast.error('The task was added, but the template was not saved.');
    }
  };

  /** True when the task was saved; otherwise `error` says why and the form stays as it was. */
  const save = async (): Promise<boolean> => {
    const title = values.title.trim();
    if (!title || savingRef.current) return false;
    savingRef.current = true;
    setIsSaving(true); setError(''); setUploaded(0);
    try {
      const workflow = projectInsightRules.workflowOf(project);
      const status = workflow.find((entry) => entry.id === values.statusId) ?? workflow.find((entry) => entry.category === 'todo') ?? workflow[0];
      const { statusId: _statusId, files, templateId: _templateId, isSavedAsTemplate, recurrence, ...fields } = values;
      taskIdRef.current ??= await projectService.newTaskId();
      await projectTaskActionService.quickCreate(project, members, {
        ...fields, title, description: values.description.trim(), ...projectInsightRules.statusChange(workflow, status), ...(recurrence ? { recurrence } : {}),
      }, { taskId: taskIdRef.current, files, onUploaded: () => setUploaded((count) => count + 1) });
      if (isSavedAsTemplate) await saveTemplate(title);
      taskIdRef.current = null;
      setValues(emptyValues(currentUserId));
      onCreated();
      return true;
    } catch (cause: unknown) {
      setError(projectWorkErrorMessage(cause, 'The task was not saved. Try again.'));
      return false;
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  return { values, change, applyTemplate, save, isSaving, uploaded, error };
}
