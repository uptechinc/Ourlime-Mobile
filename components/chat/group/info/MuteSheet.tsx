import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { MUTE_CHOICES } from '@/lib/messaging/groupChatText';
import { MUTED_ALWAYS } from '@/lib/messaging/muteState';

type MuteSheetProps = {
  visible: boolean;
  title?: string;
  /** Milliseconds, or MUTED_ALWAYS. The sheet closes itself. */
  onSelect: (mutedUntil: number) => void;
  onClose: () => void;
};

export default function MuteSheet({ visible, title = 'Mute notifications', onSelect, onClose }: MuteSheetProps) {
  const choose = (mutedUntil: number): void => {
    onClose();
    onSelect(mutedUntil);
  };
  return (
    <PickerSheet visible={visible} title={title} onClose={onClose}>
      {MUTE_CHOICES.map(({ label, durationMs }) => (
        <PickerRow key={label} role="button" label={label} onPress={() => choose(durationMs === null ? MUTED_ALWAYS : Date.now() + durationMs)} />
      ))}
    </PickerSheet>
  );
}
