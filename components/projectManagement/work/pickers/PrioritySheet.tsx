import { PRIORITY_OPTIONS } from '@/components/projectManagement/projectFormat';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import PriorityFlag from '@/components/projectManagement/work/pickers/PriorityFlag';
import type { Priority } from '@/lib/types/project';

type PrioritySheetProps = {
  visible: boolean;
  /** null when several tasks differ. */
  value: Priority | null;
  onSelect: (priority: Priority) => void;
  onClose: () => void;
};

const MOST_URGENT_FIRST = [...PRIORITY_OPTIONS].reverse();

/** Urgent, High, Medium, Low. A tap chooses and closes. */
export default function PrioritySheet({ visible, value, onSelect, onClose }: PrioritySheetProps) {
  const handleSelect = (priority: Priority): void => {
    onClose();
    if (priority !== value) onSelect(priority);
  };
  return (
    <PickerSheet visible={visible} title="Priority" onClose={onClose}>
      {MOST_URGENT_FIRST.map((option) => <PickerRow key={option.value} label={option.label} leading={<PriorityFlag priority={option.value} size={20} />} isSelected={option.value === value} onPress={() => handleSelect(option.value)} />)}
    </PickerSheet>
  );
}
