import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Mail, MoreHorizontal, Send, UserX } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { ProjectIconButton, ProjectPill, ProjectSection, ProjectSheetRow } from '@/components/projectManagement/ProjectUiParts';
import ProjectActionSheet from '@/components/projectManagement/ProjectActionSheet';
import MemberRow from '@/components/projectManagement/work/people/MemberRow';
import CustomModal from '@/components/ui/CustomModal';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { PROJECT_ROLE_COPY } from '@/lib/services/ProjectPermissionMatrix';
import type { ProjectEmailInvitation, TeamMember } from '@/lib/types/project';
import { afterModalClose } from '@/lib/utils/afterModalClose';

type PendingInvitesProps = {
  people: TeamMember[];
  emails: ProjectEmailInvitation[];
  /** Resending and cancelling need an active project and the right role. */
  canManage: boolean;
  onOpenMenu: (member: TeamMember) => void;
  onResendEmail: (invitation: ProjectEmailInvitation) => Promise<void>;
  onCancelEmail: (invitation: ProjectEmailInvitation) => Promise<void>;
};

const dayOf = (iso: string): string => {
  const date = new Date(iso);
  return Number.isFinite(date.getTime()) ? date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
};

/** Everyone who was invited and has not joined: people on Ourlime and email addresses. */
export default function PendingInvites({ people, emails, canManage, onOpenMenu, onResendEmail, onCancelEmail }: PendingInvitesProps) {
  const { colors } = useAppTheme();
  const [busyId, setBusyId] = useState('');
  const [menu, setMenu] = useState<ProjectEmailInvitation | null>(null);
  const [removing, setRemoving] = useState<ProjectEmailInvitation | null>(null);
  if (people.length + emails.length === 0) return null;

  // A new invitation lasts 14 days again and counts toward the hourly limit.
  const run = async (invitation: ProjectEmailInvitation, change: (invitation: ProjectEmailInvitation) => Promise<void>, done: string): Promise<void> => {
    if (busyId) return;
    setBusyId(invitation.id);
    try {
      await change(invitation);
      toast.success(done);
    } catch (error: unknown) {
      console.error('[PendingInvites.run] Error:', error);
      toast.error(error instanceof Error ? error.message : 'The invitation could not be changed.');
    } finally {
      setBusyId('');
    }
  };
  const expired = <ProjectPill label="Expired" tone="danger" />;

  return (
    <ProjectSection title={`Invited (${people.length + emails.length})`}>
      <View>
        {people.map((member) => (
          <MemberRow
            key={member.id}
            name={member.name}
            detail={PROJECT_ROLE_COPY[member.role].label}
            leading={<UserAvatar userId={member.id} profileImage={member.avatar} firstName={member.name} size={40} />}
            pill={member.inviteExpired ? expired : undefined}
            action={canManage ? <ProjectIconButton size={44} accessibilityLabel={`Manage the invitation for ${member.name}`} onPress={() => onOpenMenu(member)}><MoreHorizontal size={20} color={colors.icon} /></ProjectIconButton> : undefined}
          />
        ))}
        {emails.map((invitation) => (
          <MemberRow
            key={invitation.id}
            name={invitation.email}
            detail={[PROJECT_ROLE_COPY[invitation.role].label, invitation.status === 'expired' || !dayOf(invitation.expiresAt) ? '' : `until ${dayOf(invitation.expiresAt)}`].filter(Boolean).join(', ')}
            leading={<View style={[styles.mail, { backgroundColor: colors.control }]}><Mail size={18} color={colors.icon} /></View>}
            pill={invitation.status === 'expired' ? expired : undefined}
            action={canManage ? busyId === invitation.id ? <ActivityIndicator size="small" color={colors.accent} style={styles.busy} /> : <ProjectIconButton size={44} accessibilityLabel={`Manage the invitation for ${invitation.email}`} isDisabled={Boolean(busyId)} onPress={() => setMenu(invitation)}><MoreHorizontal size={20} color={colors.icon} /></ProjectIconButton> : undefined}
          />
        ))}
      </View>
      <ProjectActionSheet visible={menu !== null} title={menu?.email ?? ''} subtitle={menu ? `Invited as ${PROJECT_ROLE_COPY[menu.role].label}` : undefined} onClose={() => setMenu(null)}>
        {menu ? <>
          <ProjectSheetRow label="Resend invitation" icon={<Send size={18} color={colors.icon} />} onPress={() => { setMenu(null); void run(menu, onResendEmail, `Sent again to ${menu.email}`); }} />
          <ProjectSheetRow label="Cancel invitation" tone="danger" icon={<UserX size={18} color={colors.destructive} />} onPress={() => { setMenu(null); afterModalClose(() => setRemoving(menu)); }} />
        </> : null}
      </ProjectActionSheet>
      <CustomModal visible={removing !== null} type="danger" title="Cancel invitation?" message={`${removing?.email ?? ''} will no longer be able to join with this invitation.`} confirmText="Cancel invitation" cancelText="Keep"
        onConfirm={() => { const target = removing; setRemoving(null); if (target) void run(target, onCancelEmail, 'Invitation cancelled'); }} onCancel={() => setRemoving(null)} onClose={() => setRemoving(null)} />
    </ProjectSection>
  );
}

const styles = StyleSheet.create({ busy: { width: 44 }, mail: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' } });
