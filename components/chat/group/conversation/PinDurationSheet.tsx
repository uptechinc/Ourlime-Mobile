import { Pin } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { disappearLabel } from '@/lib/messaging/groupChatText';
import { PIN_DURATIONS } from '@/lib/types/groupChat';

type PinDurationSheetProps = { onPin: (durationMs: number) => void; onClose: () => void };

export default function PinDurationSheet({ onPin, onClose }: PinDurationSheetProps) {
  const { colors } = useAppTheme();
  return (
    <PickerSheet visible title="Pin for how long?" onClose={onClose}>
      {PIN_DURATIONS.map((duration) => (
        <PickerRow key={duration} role="button" label={disappearLabel(duration)} leading={<Pin size={20} color={colors.icon} />} onPress={() => { onClose(); onPin(duration); }} />
      ))}
    </PickerSheet>
  );
}
