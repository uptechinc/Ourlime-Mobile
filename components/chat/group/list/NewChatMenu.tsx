import { MessageCircle, MessagesSquare, UsersRound } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type NewChatMenuProps = {
  visible: boolean;
  onNewChat: () => void;
  onNewCommunity: () => void;
  onNewCommunityChat: () => void;
  onClose: () => void;
};

export default function NewChatMenu({ visible, onNewChat, onNewCommunity, onNewCommunityChat, onClose }: NewChatMenuProps) {
  const { colors } = useAppTheme();
  return (
    <PickerSheet visible={visible} title="New" onClose={onClose}>
      <PickerRow role="button" label="New chat" detail="Message a friend" leading={<MessageCircle size={20} color={colors.icon} />} onPress={onNewChat} />
      <PickerRow role="button" label="New community" detail="For a company, club or family" leading={<UsersRound size={20} color={colors.icon} />} onPress={onNewCommunity} />
      <PickerRow role="button" label="New community chat" detail="In a Community you belong to" leading={<MessagesSquare size={20} color={colors.icon} />} onPress={onNewCommunityChat} />
    </PickerSheet>
  );
}
