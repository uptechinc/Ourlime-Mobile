import { useMemo } from 'react';
import InvitePeopleSheet, { type ProjectMemberState } from '@/components/projectManagement/work/people/InvitePeopleSheet';
import { projectService } from '@/lib/services/ProjectService';
import type { ProjectTeamMember } from '@/lib/types/project';

type ProjectFriendPickerModalProps = {
  visible: boolean;
  onClose: () => void;
  projectId: string;
  projectName: string;
  existingMembers: { [userId: string]: ProjectTeamMember };
  /** Only the owner may invite admins; read from the loaded project when left out. */
  isOwner?: boolean;
  /** Called once after invitations went out, with the first person invited. */
  onMemberInvited?: (userId: string) => void;
};

/** The project board's way into the invite sheet, from its list of members. */
export default function ProjectFriendPickerModal({ visible, onClose, projectId, projectName, existingMembers, isOwner, onMemberInvited }: ProjectFriendPickerModalProps) {
  const memberStates = useMemo(() => Object.fromEntries(Object.entries(existingMembers).map(([userId, member]): [string, ProjectMemberState] => [userId, member.membershipStatus === 'pending' ? 'invited' : 'member'])), [existingMembers]);
  return (
    <InvitePeopleSheet
      visible={visible}
      projectId={projectId}
      projectName={projectName}
      memberStates={memberStates}
      isOwner={isOwner ?? projectService.getCachedProject(projectId)?.isOwner === true}
      onInvited={(results) => onMemberInvited?.(results.find((result) => result.outcome.status === 'invited' || result.outcome.status === 'emailed')?.userId ?? '')}
      onClose={onClose}
    />
  );
}
