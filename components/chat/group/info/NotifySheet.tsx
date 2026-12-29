import { AtSign, Bell, BellOff, ChevronRight } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GroupChatNotifyFor } from '@/lib/types/groupChat';

type NotifySheetProps = { visible: boolean; notifyFor: GroupChatNotifyFor; isMuted: boolean; onChoose: (notifyFor: GroupChatNotifyFor) => void; onMute: () => void; onClose: () => void };

/** Which messages of a chat tell this person. */
export default function NotifySheet({ visible, notifyFor, isMuted, onChoose, onMute, onClose }: NotifySheetProps) {
  const { colors } = useAppTheme();
  return (
    <PickerSheet visible={visible} title="Notifications" onClose={onClose}>
      <PickerRow label="All messages" leading={<Bell size={20} color={colors.icon} />} isSelected={!isMuted && notifyFor === 'all'} onPress={() => onChoose('all')} />
      <PickerRow label="Mentions only" detail="Your name, @all and replies to you" leading={<AtSign size={20} color={colors.icon} />} isSelected={!isMuted && notifyFor === 'mentions'} onPress={() => onChoose('mentions')} />
      <PickerRow label="Mute" detail={isMuted ? 'Muted now' : 'For a while or always'} leading={<BellOff size={20} color={colors.icon} />} isSelected={isMuted} trailing={isMuted ? undefined : <ChevronRight size={20} color={colors.mutedText} />} onPress={onMute} />
    </PickerSheet>
  );
}
