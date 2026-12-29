import { useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { Crown, Send, Shield, UserMinus, UserX } from 'lucide-react-native';
import { toast } from 'sonner-native';
import ProjectActionSheet from '@/components/projectManagement/ProjectActionSheet';
import { ProjectSheetRow } from '@/components/projectManagement/ProjectUiParts';
import RoleSheet from '@/components/projectManagement/work/people/RoleSheet';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { PROJECT_ASSIGNABLE_ROLES, PROJECT_ROLE_COPY } from '@/lib/services/ProjectPermissionMatrix';
import type { ProjectRole, TeamMember } from '@/lib/types/project';

type MemberMenuProps = {
  member: TeamMember | null;
  /** The owner may give the admin role and hand over the project. */
  isOwner: boolean;
  onChangeRole: (member: TeamMember, role: ProjectRole) => Promise<void>;
  onRemove: (member: TeamMember) => Promise<void>;
  onTransfer: (member: TeamMember) => Promise<void>;
  onResend: (member: TeamMember) => Promise<void>;
  onClose: () => void;
};

/** What can be done with one member or one invitation. */
export default function MemberMenu({ member, isOwner, onChangeRole, onRemove, onTransfer, onResend, onClose }: MemberMenuProps) {
  const { colors } = useAppTheme();
  const [step, setStep] = useState<'menu' | 'role' | 'remove' | 'transfer'>('menu');
  const [isBusy, setIsBusy] = useState(false);
  const isPending = member?.membershipStatus === 'pending';
  const name = member?.name ?? 'This member';
  const close = (): void => { if (isBusy) return; setStep('menu'); onClose(); };

  const run = async (operation: (target: TeamMember) => Promise<void>, success: string): Promise<void> => {
    if (isBusy || !member) return;
    setIsBusy(true);
    try {
      await operation(member);
      toast.success(success);
    } catch (error: unknown) {
      console.error('[MemberMenu.run] Error:', error);
      toast.error(error instanceof Error ? error.message : 'The change could not be saved.');
    } finally {
      setIsBusy(false);
      setStep('menu');
      onClose();
    }
  };
  const roles = PROJECT_ASSIGNABLE_ROLES.filter((role) => isOwner || role !== 'admin');

  return (
    <>
      <ProjectActionSheet visible={member !== null && step === 'menu'} title={name} subtitle={member ? `${isPending ? 'Invited as ' : ''}${PROJECT_ROLE_COPY[member.role].label}` : undefined} onClose={close}>
        {isBusy ? <ActivityIndicator color={colors.accent} style={{ marginVertical: 8 }} /> : null}
        {isPending ? <>
          <ProjectSheetRow label={member?.inviteExpired ? 'Resend invitation' : 'Send a reminder'} icon={<Send size={18} color={colors.icon} />} onPress={() => void run(onResend, member?.inviteExpired ? 'Invitation sent again' : 'Reminder sent')} />
          <ProjectSheetRow label="Change role" icon={<Shield size={18} color={colors.icon} />} onPress={() => setStep('role')} />
          <ProjectSheetRow label="Cancel invitation" tone="danger" icon={<UserX size={18} color={colors.destructive} />} onPress={() => setStep('remove')} />
        </> : <>
          <ProjectSheetRow label="Change role" icon={<Shield size={18} color={colors.icon} />} onPress={() => setStep('role')} />
          {isOwner ? <ProjectSheetRow label="Transfer ownership" detail="You become an admin" icon={<Crown size={18} color={colors.icon} />} onPress={() => setStep('transfer')} /> : null}
          <ProjectSheetRow label="Remove from project" tone="danger" icon={<UserMinus size={18} color={colors.destructive} />} onPress={() => setStep('remove')} />
        </>}
      </ProjectActionSheet>

      <RoleSheet
        visible={member !== null && step === 'role'}
        title={`Role for ${name}`}
        roles={roles}
        value={member && member.role !== 'owner' ? member.role : null}
        onSelect={(role) => void run((target) => onChangeRole(target, role), `${name} ${isPending ? 'is invited as' : 'is now'} ${PROJECT_ROLE_COPY[role].label.toLowerCase()}`)}
        onClose={() => { if (!isBusy) setStep('menu'); }}
      />

      <CustomModal
        visible={member !== null && (step === 'remove' || step === 'transfer')}
        type={step === 'transfer' ? 'warning' : 'danger'}
        title={step === 'transfer' ? 'Transfer ownership?' : isPending ? 'Cancel invitation?' : 'Remove member?'}
        message={step === 'transfer' ? `${name} will own this project. You stay on as an admin.` : isPending ? `${name} will no longer be able to join with this invitation.` : `${name} will lose access to this project.`}
        confirmText={step === 'transfer' ? 'Transfer' : isPending ? 'Cancel invitation' : 'Remove'}
        cancelText="Keep"
        isLoading={isBusy}
        onConfirm={() => void (step === 'transfer' ? run(onTransfer, `${name} now owns the project`) : run(onRemove, isPending ? 'Invitation cancelled' : `${name} was removed`))}
        onCancel={() => setStep('menu')}
        onClose={() => setStep('menu')}
      />
    </>
  );
}
