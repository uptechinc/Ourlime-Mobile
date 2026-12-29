import { Flag, FolderInput, Info, Lightbulb, LogOut, UsersRound } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GroupChatHome } from '@/lib/types/groupChat';

type CommunityMoreSheetProps = {
  visible: boolean;
  home: GroupChatHome;
  onInfo: () => void;
  onManageMembers: () => void;
  onLinkGroup: () => void;
  onSuggest: () => void;
  onReport: () => void;
  onLeave: () => void;
  onClose: () => void;
};

/** What can be done with a Community besides reading its chats. */
export default function CommunityMoreSheet({ visible, home, onInfo, onManageMembers, onLinkGroup, onSuggest, onReport, onLeave, onClose }: CommunityMoreSheetProps) {
  const { colors } = useAppTheme();
  const isOwner = home.viewerRole === 'owner';
  return (
    <PickerSheet visible={visible} title={home.title} onClose={onClose}>
      <PickerRow role="button" label="Community info" detail="Who is in it" leading={<Info size={20} color={colors.icon} />} onPress={onInfo} />
      {isOwner || home.viewerRole === 'admin' ? <PickerRow role="button" label="Manage members" leading={<UsersRound size={20} color={colors.icon} />} onPress={onManageMembers} /> : null}
      {home.canCreate ? <PickerRow role="button" label="Add an existing group" leading={<FolderInput size={20} color={colors.icon} />} onPress={onLinkGroup} /> : null}
      {!home.canCreate && home.canSuggest ? <PickerRow role="button" label="Suggest a group" leading={<Lightbulb size={20} color={colors.icon} />} onPress={onSuggest} /> : null}
      {isOwner ? null : <PickerRow role="button" label="Report Community" leading={<Flag size={20} color={colors.icon} />} onPress={onReport} />}
      {home.viewerIsMember ? <PickerRow role="button" label="Leave Community" leading={<LogOut size={20} color={colors.destructiveText} />} onPress={onLeave} /> : null}
    </PickerSheet>
  );
}
