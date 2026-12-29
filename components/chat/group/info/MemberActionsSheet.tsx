import { useState } from 'react';
import { useRouter } from 'expo-router';
import { MessageCircle, Shield, ShieldOff, UserMinus, UserRound } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useResourceStore } from '@/lib/store/useResourceStore';
import type { GroupChatMember, GroupChatRole } from '@/lib/types/groupChat';

type MemberActionsSheetProps = {
  member: GroupChatMember | null;
  viewerIsAdmin: boolean;
  /** Not in Announcements, which has everyone of the Community. */
  canRemove: boolean;
  onSetRole: (member: GroupChatMember, role: GroupChatRole) => void;
  onRemove: (member: GroupChatMember) => void;
  onClose: () => void;
};

export default function MemberActionsSheet({ member, viewerIsAdmin, canRemove, onSetRole, onRemove, onClose }: MemberActionsSheetProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [asking, setAsking] = useState<GroupChatMember | null>(null);
  // Only friends can be written to, and they are all in the chat list.
  const isFriend = useResourceStore((state) => state.conversations.data?.some((person) => person.uid === member?.userId) ?? false);
  const run = (action: () => void): void => {
    onClose();
    action();
  };
  return (
    <>
      {member ? (
        <PickerSheet visible title={member.name} onClose={onClose}>
          <PickerRow
            role="button" label="View profile" leading={<UserRound size={20} color={colors.icon} />}
            onPress={() => run(() => router.push({ pathname: '/profile/[username]', params: { username: member.userName || member.userId } }))}
          />
          {isFriend ? <PickerRow role="button" label="Message" leading={<MessageCircle size={20} color={colors.icon} />} onPress={() => run(() => router.push({ pathname: '/chat/[id]', params: { id: member.userId } }))} /> : null}
          {viewerIsAdmin ? (
            <PickerRow
              role="button" label={member.role === 'admin' ? 'Remove as group admin' : 'Make group admin'}
              leading={member.role === 'admin' ? <ShieldOff size={20} color={colors.icon} /> : <Shield size={20} color={colors.icon} />}
              onPress={() => run(() => onSetRole(member, member.role === 'admin' ? 'member' : 'admin'))}
            />
          ) : null}
          {viewerIsAdmin && canRemove ? <PickerRow role="button" label="Remove from group" leading={<UserMinus size={20} color={colors.destructiveText} />} onPress={() => setAsking(member)} /> : null}
          <CustomModal
            visible={asking !== null} type="danger" title={`Remove ${member.name}?`} message="They stop getting messages from this group. They stay in the Community."
            confirmText="Remove" cancelText="Cancel" onConfirm={() => { setAsking(null); run(() => onRemove(member)); }} onClose={() => setAsking(null)}
          />
        </PickerSheet>
      ) : null}
    </>
  );
}
