import { useEffect, useState } from 'react';
import { projectService } from '@/lib/services/ProjectService';
import type { ProjectWorkspacePageUpdate } from '@/lib/services/ProjectWorkspacePageService';
import type { Milestone, Task, TaskTemplate } from '@/lib/types/project';

type WorkspaceCollections = { tasks: Task; milestones: Milestone; templates: TaskTemplate };
type WorkspaceParts = { [Key in keyof WorkspaceCollections]: { entries?: WorkspaceCollections[Key][]; ready: boolean } };
type WorkspaceSnapshot = WorkspaceParts & { key: string; error?: string };

const EMPTY_TASKS: Task[] = [];
const EMPTY_MILESTONES: Milestone[] = [];
const EMPTY_TEMPLATES: TaskTemplate[] = [];

export function useProjectWorkspaceData(projectId: string, viewerId: string | undefined, memberAccepted: boolean) {
  const key = `${viewerId}:${projectId}`;
  const [snapshot, setSnapshot] = useState<WorkspaceSnapshot | null>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!projectId || !viewerId || !memberAccepted) return;
    const initial: WorkspaceSnapshot = { key, tasks: { ready: false }, milestones: { ready: false }, templates: { ready: false } };
    setSnapshot(initial);
    const subscriptions: (() => void)[] = [];
    let active = true;
    const stop = () => {
      if (!active) return;
      active = false;
      subscriptions.forEach((unsubscribe) => unsubscribe());
    };
    const handleFailure = (error: Error) => {
      if (!active) return;
      stop();
      setSnapshot({ ...initial, error: error.message || 'Unable to sync the project workspace.' });
    };
    const handleUpdate = <Key extends keyof WorkspaceCollections>(part: Key, update: ProjectWorkspacePageUpdate<WorkspaceCollections[Key]>) => {
      if (!active) return;
      setSnapshot((previous) => {
        if (previous?.key !== key || previous.error) return previous;
        return {
          ...previous,
          [part]: update.status === 'ready' ? { ready: true, entries: update.entries } : { ...previous[part], ready: false },
        };
      });
    };
    try {
      subscriptions.push(projectService.subscribeToTasks(projectId, (update) => handleUpdate('tasks', update), handleFailure));
      subscriptions.push(projectService.subscribeToMilestones(projectId, (update) => handleUpdate('milestones', update), handleFailure));
      subscriptions.push(projectService.subscribeToTaskTemplates(projectId, (update) => handleUpdate('templates', update), handleFailure));
    } catch (error: unknown) {
      handleFailure(error instanceof Error ? error : new Error('Unable to sync the project workspace.'));
    }
    return stop;
  }, [key, memberAccepted, projectId, reload, viewerId]);

  const current = memberAccepted && snapshot?.key === key ? snapshot : null;
  return {
    tasks: current?.tasks.entries ?? EMPTY_TASKS,
    milestones: current?.milestones.entries ?? EMPTY_MILESTONES,
    taskTemplates: current?.templates.entries ?? EMPTY_TEMPLATES,
    tasksLoaded: current?.tasks.entries !== undefined,
    tasksReady: current?.tasks.ready === true,
    milestonesLoaded: current?.milestones.entries !== undefined,
    milestonesReady: current?.milestones.ready === true,
    templatesLoaded: current?.templates.entries !== undefined,
    templatesReady: current?.templates.ready === true,
    error: current?.error,
    retry: () => setReload((count) => count + 1),
  };
}
