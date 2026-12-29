import { Phone, Video } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { groupCallService } from '@/lib/services/GroupCallService';

type StartCallSheetProps = { chatId: string; name: string; onClose: () => void };

/** Voice or video. The choice also keeps one slip of the finger from notifying a whole group. */
export default function StartCallSheet({ chatId, name, onClose }: StartCallSheetProps) {
  const { colors } = useAppTheme();
  const start = (isVideo: boolean): void => {
    onClose();
    groupCallService.open({ action: 'start_call', chatId, name, isVideo });
  };
  return (
    <PickerSheet visible title="Call this group" onClose={onClose}>
      <PickerRow role="button" label="Voice call" detail="Everyone in the group is told" leading={<Phone size={20} color={colors.icon} />} onPress={() => start(false)} />
      <PickerRow role="button" label="Video call" detail="Starts with your camera on" leading={<Video size={20} color={colors.icon} />} onPress={() => start(true)} />
    </PickerSheet>
  );
}
