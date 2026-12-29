import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Info, Link2, LogOut, MoreHorizontal, UserPlus } from 'lucide-react-native';
import ProjectActionSheet from '@/components/projectManagement/ProjectActionSheet';
import { PROJECT_RIPPLE, ProjectButton, ProjectIconButton, ProjectSection } from '@/components/projectManagement/ProjectUiParts';
import MemberMenu from '@/components/projectManagement/work/people/MemberMenu';
import MemberRow from '@/components/projectManagement/work/people/MemberRow';
import PendingInvites from '@/components/projectManagement/work/people/PendingInvites';
import ProjectInviteLinkSheet from '@/components/projectManagement/work/people/ProjectInviteLinkSheet';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { PROJECT_ROLE_COPY, PROJECT_ROLE_IDS, projectPermissions } from '@/lib/services/ProjectPermissionMatrix';
import type { ProjectEmailInvitation, ProjectRecord, ProjectRole, TeamMember } from '@/lib/types/project';

type ProjectTeamPanelProps = {
  project: ProjectRecord;
  teamMembers: TeamMember[];
  currentUserId: string;
  /** False with the reason when inviting is not possible right now (read-only project, viewer, session). */
  canInvite: boolean;
  onInvite: () => void;
  onChangeRole: (member: TeamMember, role: ProjectRole) => Promise<void>;
  onRemove: (member: TeamMember) => Promise<void>;
  onTransfer: (member: TeamMember) => Promise<void>;
  onResendInvite: (member: TeamMember) => Promise<void>;
  /** Email invitations, pending and expired (loaded for owners and admins only). */
  emailInvitations: ProjectEmailInvitation[];
  onResendEmailInvite: (invitation: ProjectEmailInvitation) => Promise<void>;
  onCancelEmailInvite: (invitation: ProjectEmailInvitation) => Promise<void>;
  /** The one automation that runs today: new tasks with nobody on them go to the project owner. */
  autoAssignEnabled: boolean;
  onToggleAutoAssign: () => Promise<void>;
  onLeave: () => void;
};

/** Who is in the project and who was invited, their roles, the invite link, and leaving. */
export default function ProjectTeamPanel({ project, teamMembers, currentUserId, canInvite, onInvite, onChangeRole, onRemove, onTransfer, onResendInvite, emailInvitations, onResendEmailInvite, onCancelEmailInvite, autoAssignEnabled, onToggleAutoAssign, onLeave }: ProjectTeamPanelProps) {
  const { colors } = useAppTheme();
  const [menuMember, setMenuMember] = useState<TeamMember | null>(null);
  const [openSheet, setOpenSheet] = useState<'link' | 'roles' | null>(null);
  const [isToggling, setIsToggling] = useState(false);
  const canManage = projectPermissions.can(project.role, 'project.manage_members');
  const isActive = project.status === 'active';
  const accepted = teamMembers.filter((member) => member.isOwner || member.membershipStatus !== 'pending')
    .sort((first, second) => Number(second.isOwner) - Number(first.isOwner) || PROJECT_ROLE_IDS.indexOf(first.role) - PROJECT_ROLE_IDS.indexOf(second.role) || first.name.localeCompare(second.name));
  const pending = teamMembers.filter((member) => !member.isOwner && member.membershipStatus === 'pending');

  const handleToggle = async (): Promise<void> => {
    if (isToggling) return;
    setIsToggling(true);
    try { await onToggleAutoAssign(); } finally { setIsToggling(false); }
  };

  return (
    <View style={styles.panel}>
      <ProjectSection title={`Members (${accepted.length})`} action={<ProjectIconButton size={44} accessibilityLabel="What each role can do" onPress={() => setOpenSheet('roles')}><Info size={20} color={colors.icon} /></ProjectIconButton>}>
        {canInvite || (canManage && isActive) ? (
          <View style={styles.invite}>
            {canInvite ? <ProjectButton label="Invite people" isCompact icon={<UserPlus size={18} color="#ffffff" />} onPress={onInvite} style={{ flex: 1 }} /> : null}
            {canManage && isActive ? <Pressable accessibilityRole="button" accessibilityLabel="Invite link" onPress={() => setOpenSheet('link')} android_ripple={PROJECT_RIPPLE} style={[styles.link, { borderColor: colors.border }]}><Link2 size={20} color={colors.icon} /></Pressable> : null}
          </View>
        ) : null}
        <View>
          {accepted.map((member) => (
            <MemberRow
              key={member.id}
              name={member.id === currentUserId ? `${member.name} (you)` : member.name}
              detail={PROJECT_ROLE_COPY[member.isOwner ? 'owner' : member.role].label}
              leading={<UserAvatar userId={member.id} profileImage={member.avatar} firstName={member.name} size={40} />}
              action={canManage && isActive && !member.isOwner && member.id !== currentUserId ? <ProjectIconButton size={44} accessibilityLabel={`Manage ${member.name}`} onPress={() => setMenuMember(member)}><MoreHorizontal size={20} color={colors.icon} /></ProjectIconButton> : undefined}
            />
          ))}
        </View>
      </ProjectSection>

      <PendingInvites people={pending} emails={canManage ? emailInvitations : []} canManage={canManage && isActive} onOpenMenu={setMenuMember} onResendEmail={onResendEmailInvite} onCancelEmail={onCancelEmailInvite} />

      {canManage ? (
        <ProjectSection title="New tasks">
          <View style={styles.switchRow}>
            <Text style={{ flex: 1, color: colors.secondaryText, fontSize: 14, lineHeight: 20 }}>Give a task to the project owner when nobody is picked</Text>
            {isToggling ? <ActivityIndicator size="small" color={colors.accent} /> : null}
            <Switch value={autoAssignEnabled} onValueChange={() => void handleToggle()} disabled={isToggling || !isActive} accessibilityLabel="Give unassigned new tasks to the project owner" trackColor={{ true: colors.accent, false: colors.border }} />
          </View>
        </ProjectSection>
      ) : null}

      {!project.isOwner ? <ProjectButton label="Leave project" variant="danger" icon={<LogOut size={18} color={colors.destructiveText} />} onPress={onLeave} /> : null}

      <MemberMenu member={menuMember} isOwner={project.role === 'owner'} onChangeRole={onChangeRole} onRemove={onRemove} onTransfer={onTransfer} onResend={onResendInvite} onClose={() => setMenuMember(null)} />
      <ProjectInviteLinkSheet visible={openSheet === 'link'} projectId={project.id} projectName={project.name} onClose={() => setOpenSheet(null)} />
      <ProjectActionSheet visible={openSheet === 'roles'} title="What each role can do" onClose={() => setOpenSheet(null)}>
        {PROJECT_ROLE_IDS.map((role) => (
          <View key={role} accessible style={styles.role}>
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{PROJECT_ROLE_COPY[role].label}</Text>
            <Text style={{ color: colors.mutedText, fontSize: 13, lineHeight: 18 }}>{PROJECT_ROLE_COPY[role].description}</Text>
          </View>
        ))}
      </ProjectActionSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: 12 },
  switchRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 },
  invite: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  link: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, overflow: 'hidden' },
  role: { gap: 4, paddingHorizontal: 16, paddingVertical: 8 },
});
