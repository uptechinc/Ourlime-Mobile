import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import ProjectActivityPanel from '@/components/projectManagement/ProjectActivityPanel';
import ProjectBudgetPanel from '@/components/projectManagement/ProjectBudgetPanel';
import ProjectClientsPanel from '@/components/projectManagement/ProjectClientsPanel';
import ProjectContributionRequestsPanel from '@/components/projectManagement/ProjectContributionRequestsPanel';
import ProjectDeliverablesPanel from '@/components/projectManagement/ProjectDeliverablesPanel';
import ProjectFilesPanel from '@/components/projectManagement/ProjectFilesPanel';
import ProjectMilestonesPanel from '@/components/projectManagement/ProjectMilestonesPanel';
import ProjectOutcomeCard from '@/components/projectManagement/ProjectOutcomeCard';
import ProjectOverviewExtras from '@/components/projectManagement/ProjectOverviewExtras';
import ProjectRegistersPanel from '@/components/projectManagement/ProjectRegistersPanel';
import ProjectReportPanel from '@/components/projectManagement/ProjectReportPanel';
import ProjectTeamPanel from '@/components/projectManagement/ProjectTeamPanel';
import ProjectTimesheetsPanel from '@/components/projectManagement/ProjectTimesheetsPanel';
import { PROJECT_GUTTER } from '@/components/projectManagement/ProjectUiParts';
import ProjectWorkloadPanel from '@/components/projectManagement/ProjectWorkloadPanel';
import { projectReviewHref } from '@/components/projectManagement/projectReviewRoute';
import ProjectDashboardView from '@/components/projectManagement/work/insights/ProjectDashboardView';
import ProjectOverviewView from '@/components/projectManagement/work/views/ProjectOverviewView';
import type { ProjectViewContext } from '@/components/projectManagement/work/views/projectViewContext';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ProjectManagement } from '@/lib/hooks/useProjectManagement';
import type { useProjectRecords } from '@/lib/hooks/useProjectRecords';
import { projectEntitlementService } from '@/lib/services/ProjectEntitlementService';
import { projectLifecycleRules } from '@/lib/services/ProjectLifecycleRules';
import { projectPermissions } from '@/lib/services/ProjectPermissionMatrix';
import { projectService } from '@/lib/services/ProjectService';
import type { ProjectTaskFilter } from '@/lib/services/ProjectTaskFilterRules';
import type { ProjectViewId } from '@/lib/services/ProjectViewPreferenceService';
import type { Task, TeamMember } from '@/lib/types/project';

type ProjectRecordAreaProps = {
  view: Exclude<ProjectViewId, 'list' | 'board' | 'calendar' | 'timeline'>;
  context: ProjectViewContext;
  /** Archived tasks included. */
  allTasks: Task[];
  /** Invited people included. */
  teamMembers: TeamMember[];
  records: ReturnType<typeof useProjectRecords>;
  management: ProjectManagement;
  canInvite: boolean;
  isRefreshing: boolean;
  isAddingMilestone: boolean;
  onRefresh: () => void;
  onReload: () => Promise<void>;
  onSetView: (view: ProjectViewId) => void;
  onOpenFiltered: (filter: Partial<ProjectTaskFilter>) => void;
  onCreateTaskIn: (milestoneId: string) => void;
  onAddMilestone: () => void;
  onCloseAddMilestone: () => void;
  onInvite: () => void;
  onEditDetails: () => void;
  onChangeStatus: () => void;
  onUpgrade: () => void;
  onLeave: () => void;
};

/** Every view that is not a list of tasks: workload, dashboard and the project's records. */
export default function ProjectRecordArea(props: ProjectRecordAreaProps) {
  const { view, context, allTasks, teamMembers, records, management, canInvite, isRefreshing, onRefresh, onReload } = props;
  const { colors } = useAppTheme();
  const router = useRouter();
  const { project, milestones, canWrite, tasks, source, onOpenTask } = context;
  const { currentUserId } = source;
  const projectId = project.id;
  const members = source.members as TeamMember[];
  const canManageSettings = projectPermissions.can(project.role, 'project.edit');
  const canManage = canWrite && canManageSettings;
  const isWritable = projectLifecycleRules.isWritable(project.status);
  const nameOf = (userId: string): string => (userId === currentUserId ? 'you' : context.memberById.get(userId)?.name ?? records.stakeholderNames[userId] ?? 'a former member');

  const handleOpenTaskId = (taskId: string): boolean => {
    const task = tasks.find((entry) => entry.id === taskId);
    if (task) onOpenTask(task);
    return Boolean(task);
  };

  const renderView = (): ReactNode => {
    switch (view) {
      case 'workload': return <ProjectWorkloadPanel projectId={projectId} currentUserId={currentUserId} active={isWritable} tasks={tasks} teamMembers={members} people={teamMembers} onSelectTask={onOpenTask} />;
      case 'dashboard': return <ProjectDashboardView tasks={tasks} milestones={milestones} members={members} people={teamMembers} workflow={source.workflow} currentUserId={currentUserId} today={source.today} onOpenFiltered={props.onOpenFiltered} />;
      case 'overview': return (
        <ProjectOverviewView project={project} tasks={tasks} milestones={milestones} memberCount={members.length} ownerName={members.find((member) => member.isOwner)?.name || project.ownerName} currentUserId={currentUserId} canManage={canManageSettings && isWritable} canWrite={canWrite}
          onOpenTask={onOpenTask} onOpenFiltered={props.onOpenFiltered} onCreateTask={context.onCreateTask} onInvite={props.onInvite} onEditDetails={props.onEditDetails} onAddMilestone={props.onAddMilestone} onOpenMilestones={() => props.onSetView('milestones')} onChangeStatus={props.onChangeStatus}>
          {canManageSettings ? <ProjectBudgetPanel projectId={projectId} active={isWritable} /> : null}
          {project.latestOutcomeId && (project.status === 'completed' || project.status === 'archived') ? <ProjectOutcomeCard projectId={projectId} outcomeId={project.latestOutcomeId} nameOf={nameOf} currentUserId={currentUserId} teamMembers={teamMembers} canManage={canManageSettings} projectStatus={project.status} /> : null}
          <ProjectOverviewExtras project={project} tasks={allTasks} members={members} currentUserId={currentUserId} canManage={canManageSettings} canLink={canWrite && projectPermissions.can(project.role, 'link.manage')} onOpenTask={handleOpenTaskId} />
          <ProjectContributionRequestsPanel projectId={projectId} />
          <ProjectActivityPanel projectId={projectId} teamMembers={teamMembers} currentUserId={currentUserId} refreshKey={[project.status, project.statusChangedAt?.getTime() ?? 0, project.communityLink?.status ?? '', ...teamMembers.map((member) => `${member.id}:${member.role}:${member.membershipStatus ?? ''}`)].join('|')} />
        </ProjectOverviewView>
      );
      case 'milestones': return <ProjectMilestonesPanel project={project} milestones={milestones} tasks={allTasks} members={members} canEdit={canWrite} currentUserId={currentUserId} isCreateOpen={props.isAddingMilestone} onOpenCreate={props.onAddMilestone} onCloseCreate={props.onCloseAddMilestone} onOpenTask={onOpenTask} onAddTask={props.onCreateTaskIn} onOpenFiltered={props.onOpenFiltered} />;
      case 'people': return (
        <ProjectTeamPanel project={project} teamMembers={teamMembers} currentUserId={currentUserId} canInvite={canInvite} onInvite={props.onInvite} emailInvitations={records.emailInvitations} autoAssignEnabled={projectEntitlementService.isAutomationRuleEnabled(project, '1')} onToggleAutoAssign={management.toggleAutoAssign} onLeave={props.onLeave}
          onChangeRole={async (member, role) => { await projectService.changeMemberRole(projectId, member.id, role); await onReload(); }}
          onRemove={async (member) => { if (member.membershipStatus === 'pending') await projectService.cancelInvite(projectId, member.id); else await projectService.removeMember(projectId, member.id); await onReload(); }}
          onTransfer={async (member) => { await projectService.transferOwnership(projectId, member.id); await onReload(); }}
          onResendInvite={async (member) => { await projectService.resendInvite(projectId, member.id); if (member.inviteExpired) await onReload(); }}
          onResendEmailInvite={async (invitation) => { await projectService.resendEmailInvite(projectId, invitation); await records.loadEmailInvitations(); }}
          onCancelEmailInvite={async (invitation) => { await projectService.cancelEmailInvite(projectId, invitation.id); await records.loadEmailInvitations(); }} />
      );
      case 'files': return <ProjectFilesPanel project={project} tasks={allTasks} teamMembers={teamMembers} onOpenUpgrade={props.onUpgrade} onSelectTask={onOpenTask} />;
      case 'deliverables': return (
        <ProjectDeliverablesPanel projectId={projectId} deliverables={records.deliverables} milestones={milestones} members={members} stakeholders={records.stakeholders} stakeholderNames={records.stakeholderNames} currentUserId={currentUserId} canWrite={canWrite} canManage={canManage}
          stakeholdersEnabled={project.modules?.stakeholders === true} isLoading={records.isLoadingDeliverables} loadError={records.deliverablesError} onReload={records.loadDeliverables} />
      );
      case 'registers': return <ProjectRegistersPanel projectId={projectId} members={members} currentUserId={currentUserId} canWrite={canWrite} canManage={canManage} />;
      case 'clients': return <ProjectClientsPanel projectId={projectId} milestones={milestones} stakeholders={records.stakeholders} stakeholderNames={records.stakeholderNames} canManage={canManage} canWrite={canWrite} onReload={records.loadStakeholders} onOpenReview={() => router.push(projectReviewHref(projectId))} />;
      case 'time': return <ProjectTimesheetsPanel project={project} tasks={allTasks} teamMembers={teamMembers} currentUserId={currentUserId} canManage={canManageSettings} canLog={canWrite} />;
      case 'report': return <ProjectReportPanel key={JSON.stringify([project.role, project.modules])} projectId={projectId} onExport={(kind) => void management.exportProject(kind)} nameOf={(userId) => { const name = nameOf(userId); return `${name.charAt(0).toUpperCase()}${name.slice(1)}`; }} />;
    }
  };

  return (
    // Keyed by view so each one opens at its top.
    <ScrollView key={view} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.accent} />}>
      {renderView()}
      <CopyrightFooter />
    </ScrollView>
  );
}

const styles = StyleSheet.create({ content: { padding: PROJECT_GUTTER, paddingBottom: 48, gap: 12 } });
