import { useState } from 'react';
import { useRouter } from 'expo-router';
import { History, MessageCircle, Shield, ShieldOff, UserMinus, UserRound } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useResourceStore } from '@/lib/store/useResourceStore';
import { canRemoveMember, communityStaffRole } from '@/lib/messaging/groupMembers';
import { HISTORY_COUNTS, type GroupChatHome, type GroupChatMember, type GroupChatRole } from '@/lib/types/groupChat';
import SheetNote from './SheetNote';

type MemberActionsSheetProps = {
  member: GroupChatMember | null;
  /** Who runs the Community; null outside one, or until it is loaded. */
  home: GroupChatHome | null;
  viewerIsAdmin: boolean;
  /** Not in Announcements, which has everyone of the Community. */
  canRemove: boolean;
  /** Outside any Community. */
  isStandalone: boolean;
  /** Left out where people see earlier messages anyway, or this person may not show them. */
  onShareHistory?: (member: GroupChatMember, count: number) => void;
  onSetRole: (member: GroupChatMember, role: GroupChatRole) => void;
  onRemove: (member: GroupChatMember) => void;
  /** Only offered to the Community's owner. */
  onRemoveCommunityAdmin: (member: GroupChatMember) => void;
  onClose: () => void;
};

export default function MemberActionsSheet({ member, home, viewerIsAdmin, canRemove, isStandalone, onShareHistory, onSetRole, onRemove, onRemoveCommunityAdmin, onClose }: MemberActionsSheetProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [asking, setAsking] = useState<GroupChatMember | null>(null);
  const [demoting, setDemoting] = useState<GroupChatMember | null>(null);
  const staffRole = member ? communityStaffRole(member.userId, home) : null;
  // Only friends can be written to, and they are all in the chat list.
  const isFriend = useResourceStore((state) => state.conversations.data?.some((person) => person.uid === member?.userId) ?? false);
  const [isChoosingCount, setIsChoosingCount] = useState(false);
  const run = (action: () => void): void => {
    setIsChoosingCount(false);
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
          {onShareHistory ? <PickerRow role="button" label="Show earlier messages" detail="From before they joined" leading={<History size={20} color={colors.icon} />} onPress={() => setIsChoosingCount(true)} /> : null}
          <PickerSheet visible={isChoosingCount} title={`Show ${member.name} earlier messages`} onClose={() => setIsChoosingCount(false)}>
            {HISTORY_COUNTS.map((count) => <PickerRow key={count} role="button" label={`Last ${count} messages`} onPress={() => run(() => onShareHistory?.(member, count))} />)}
          </PickerSheet>
          {viewerIsAdmin && staffRole === null ? (
            <PickerRow
              role="button" label={member.role === 'admin' ? 'Remove as group admin' : 'Make group admin'}
              leading={member.role === 'admin' ? <ShieldOff size={20} color={colors.icon} /> : <Shield size={20} color={colors.icon} />}
              onPress={() => run(() => onSetRole(member, member.role === 'admin' ? 'member' : 'admin'))}
            />
          ) : null}
          {staffRole === 'admin' && home?.viewerRole === 'owner' ? (
            <PickerRow role="button" label="Remove as Community admin" leading={<ShieldOff size={20} color={colors.icon} />} onPress={() => setDemoting(member)} />
          ) : staffRole === 'admin' && viewerIsAdmin ? <SheetNote text="Admin of the whole Community. Only the Community owner can change this." /> : null}
          {viewerIsAdmin && canRemove && canRemoveMember(member.userId, home) ? <PickerRow role="button" label="Remove from group" leading={<UserMinus size={20} color={colors.destructiveText} />} onPress={() => setAsking(member)} /> : null}
          <CustomModal
            visible={asking !== null} type="danger" title={`Remove ${member.name}?`} message={`They stop getting messages from this group.${isStandalone ? '' : ' They stay in the Community.'}`}
            confirmText="Remove" cancelText="Cancel" onConfirm={() => { setAsking(null); run(() => onRemove(member)); }} onClose={() => setAsking(null)}
          />
          <CustomModal
            visible={demoting !== null} type="warning" title={`Remove ${member.name} as Community admin?`} message="They stop being an admin of the Community and of its groups, except groups they made. They stay in the Community."
            confirmText="Remove" cancelText="Cancel" onConfirm={() => { setDemoting(null); run(() => onRemoveCommunityAdmin(member)); }} onClose={() => setDemoting(null)}
          />
        </PickerSheet>
      ) : null}
    </>
  );
}
