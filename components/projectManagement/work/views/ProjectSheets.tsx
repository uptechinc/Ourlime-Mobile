import { useMemo } from 'react';
import { useRouter } from 'expo-router';
import ProjectFormSheet from '@/components/projectManagement/ProjectFormSheet';
import ProjectFriendPickerModal from '@/components/projectManagement/ProjectFriendPickerModal';
import ProjectLifecycleSheet from '@/components/projectManagement/ProjectLifecycleSheet';
import ProjectSettingsExtras from '@/components/projectManagement/ProjectSettingsExtras';
import ProjectUpgradeSheet from '@/components/projectManagement/ProjectUpgradeSheet';
import ProjectMenuSheet from '@/components/projectManagement/work/views/ProjectMenuSheet';
import CustomModal from '@/components/ui/CustomModal';
import type { ProjectManagement } from '@/lib/hooks/useProjectManagement';
import { projectPermissions } from '@/lib/services/ProjectPermissionMatrix';
import { projectService } from '@/lib/services/ProjectService';
import type { ProjectRecord, ProjectStatus, ProjectTeamMember, TeamMember } from '@/lib/types/project';

/** The one sheet open about the project itself. `target` opens the status sheet straight on one confirmation. */
export type ProjectSheet = { kind: 'menu' | 'more' | 'invite' | 'details' | 'plan' | 'leave' } | { kind: 'status'; target: ProjectStatus | null };

type ProjectSheetsProps = {
  sheet: ProjectSheet | null;
  project: ProjectRecord;
  teamMembers: TeamMember[];
  management: ProjectManagement;
  /** Null when the deliverables module is off. */
  acceptedDeliverableCount: number | null;
  onOpen: (sheet: ProjectSheet | null) => void;
  onReload: () => Promise<void>;
  onShowPeople: () => void;
  /** At least one invitation went out. */
  onInvited: () => void;
};

/** Menu, details, status, plan, invitations and leaving. */
export default function ProjectSheets({ sheet, project, teamMembers, management, acceptedDeliverableCount, onOpen, onReload, onShowPeople, onInvited }: ProjectSheetsProps) {
  const router = useRouter();
  const canManage = projectPermissions.can(project.role, 'project.edit');
  const kind = sheet?.kind;
  const handleClose = (): void => onOpen(null);
  const existingMembers = useMemo(() => Object.fromEntries(teamMembers.map((member): [string, ProjectTeamMember] => [member.id, { role: member.role, membershipStatus: member.membershipStatus }])), [teamMembers]);
  return (
    <>
      <ProjectMenuSheet visible={kind === 'menu'} project={project} canManage={canManage} onClose={handleClose} onChangeStatus={() => onOpen({ kind: 'status', target: null })} onEditDetails={() => onOpen({ kind: 'details' })} onUpgrade={() => onOpen({ kind: 'plan' })} onLeave={() => onOpen({ kind: 'leave' })}
        onOpenPublicPage={() => router.push({ pathname: '/projectManagement/[id]/public', params: { id: project.id } })} />
      <ProjectFriendPickerModal visible={kind === 'invite'} onClose={handleClose} projectId={project.id} projectName={project.name} existingMembers={existingMembers} isOwner={project.isOwner} onMemberInvited={onInvited} />
      <ProjectFormSheet visible={kind === 'details'} project={project} title={canManage ? 'Edit details' : 'Project details'} readOnly={!canManage} onClose={handleClose} onSubmit={async (values) => { await management.saveDetails(values); handleClose(); }}
        footer={<ProjectSettingsExtras project={project} onDelete={async () => { await management.deleteProject(); handleClose(); }} onModulesChanged={() => void onReload()} onChangeStatus={() => onOpen({ kind: 'status', target: null })} onOpenPeople={onShowPeople} />} />
      <ProjectLifecycleSheet visible={kind === 'status'} projectId={project.id} projectName={project.name} status={project.status} initialTarget={sheet?.kind === 'status' ? sheet.target : null} onClose={handleClose} onConfirm={management.changeStatus} onStale={() => void onReload()} acceptedDeliverableCount={acceptedDeliverableCount} />
      <ProjectUpgradeSheet visible={kind === 'plan'} projectName={project.name} currentTier={project.planTier} onClose={handleClose} onUpgrade={() => projectService.updateProjectPlan(project.id, { planTier: 'premium' })} />
      <CustomModal visible={kind === 'leave'} type="danger" title="Leave project?" message={`You will lose access to ${project.name}. Someone on the project can invite you back.`} confirmText={management.isLeaving ? 'Leaving…' : 'Leave project'} cancelText="Stay" isLoading={management.isLeaving}
        onConfirm={() => void management.leaveProject().then(handleClose)} onCancel={handleClose} onClose={handleClose} />
    </>
  );
}
