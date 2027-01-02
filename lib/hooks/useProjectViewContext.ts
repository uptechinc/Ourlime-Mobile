import { useMemo } from 'react';
import type { ProjectViewContext } from '@/components/projectManagement/work/views/projectViewContext';
import { showUndoToast } from '@/components/ui/UndoToast';
import type { ProjectTaskActions } from '@/lib/hooks/useProjectTaskActions';
import { InteractionFeedbackService } from '@/lib/services/InteractionFeedbackService';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectPermissions } from '@/lib/services/ProjectPermissionMatrix';
import { projectService } from '@/lib/services/ProjectService';
import type { TaskPlace } from '@/lib/services/ProjectTaskGroupRules';
import type { Milestone, ProjectRecord, Task, TeamMember } from '@/lib/types/project';
import { statusOfTask } from '@/lib/types/projectWork';

type ViewContextInput = {
  project: ProjectRecord;
  tasks: Task[];
  milestones: Milestone[];
  /** Invited people included. */
  teamMembers: TeamMember[];
  currentUserId: string;
  canWrite: boolean;
  activeTimerTaskId: string | null;
  actions: ProjectTaskActions;
  onOpenTask: ProjectViewContext['onOpenTask'];
  onCreateTask: ProjectViewContext['onCreateTask'];
  onPick: ProjectViewContext['onPick'];
  onShowTasks: ProjectViewContext['onShowTasks'];
};

/** What the list, board, calendar and timeline share. The four handlers must be stable. */
export function useProjectViewContext({ project, tasks, milestones, teamMembers, currentUserId, canWrite, activeTimerTaskId, actions, onOpenTask, onCreateTask, onPick, onShowTasks }: ViewContextInput): ProjectViewContext {
  const today = projectInsightRules.today();
  return useMemo(() => {
    const live = tasks.filter((task) => task.archived !== true);
    const byId = projectInsightRules.indexById(live);
    const isInvited = (member: TeamMember): boolean => !member.isOwner && member.membershipStatus === 'pending';
    const members = teamMembers.filter((member) => !isInvited(member));
    const invited = teamMembers.filter(isInvited);
    const memberById = new Map(teamMembers.map((member) => [member.id, member]));
    const milestoneNames = new Map(milestones.map((milestone) => [milestone.id, milestone.name]));
    const workflow = projectInsightRules.workflowOf(project);
    const nameOf = (userId: string): string => (userId === currentUserId ? 'me' : memberById.get(userId)?.name ?? 'a former member');

    const handleToggleDone = async (task: Task): Promise<void> => {
      const before = statusOfTask(workflow, task);
      const isFinishing = projectInsightRules.isOpen(task);
      const target = workflow.find((status) => status.category === (isFinishing ? 'done' : 'todo'));
      if (!target) return;
      void InteractionFeedbackService.getInstance().play(isFinishing ? 'success' : 'selection');
      const isSaved = await actions.update(task, projectInsightRules.statusChange(workflow, target));
      if (!isSaved || !isFinishing) return;
      const stillOpen = projectInsightRules.openDependencies(task, byId).length;
      showUndoToast('Task finished', () => void actions.update(task, projectInsightRules.statusChange(workflow, before)), stillOpen > 0 ? `${stillOpen} ${stillOpen === 1 ? 'task it waited on is' : 'tasks it waited on are'} still open` : undefined);
    };
    return {
      project, milestones, memberById, canWrite, activeTimerTaskId, actions, onOpenTask, onCreateTask, onPick, onShowTasks,
      tasks: live,
      source: { workflow, members, invited, milestones, currentUserId, canAssignOthers: projectPermissions.can(project.role, 'task.assign_any'), today },
      milestoneNameOf: (milestoneId) => (milestoneId ? milestoneNames.get(milestoneId) ?? '' : ''),
      blockedByCountOf: (task) => projectInsightRules.blockers(task, byId).length,
      canEditTask: (task) => projectPermissions.canEditTask(project.role, currentUserId, task),
      onToggleDone: (task) => void handleToggleDone(task),
      onQuickAdd: async (title, place) => (await actions.quickCreate({ ...place, title })) !== null,
      assigneeHint: (place: TaskPlace): string => {
        if (place.assignedToAll) return 'For everyone';
        const userId = place.assignee || projectService.defaultAssignee(project, members);
        return userId ? `For ${nameOf(userId)}` : '';
      },
    };
  }, [actions, activeTimerTaskId, canWrite, currentUserId, milestones, onCreateTask, onOpenTask, onPick, onShowTasks, project, tasks, teamMembers, today]);
}
