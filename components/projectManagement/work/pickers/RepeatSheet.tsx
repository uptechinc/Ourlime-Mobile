import { Text } from 'react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { RecurrenceFrequency, RecurrenceRule } from '@/lib/types/project';

type RepeatSheetProps = { visible: boolean; value: RecurrenceRule | null | undefined; onSelect: (rule: RecurrenceRule | null) => void; onClose: () => void };

const UNITS: { [frequency in RecurrenceFrequency]: string } = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' };
const CHOICES: { frequency: RecurrenceFrequency; interval: number; label: string }[] = [
  { frequency: 'daily', interval: 1, label: 'Every day' }, { frequency: 'weekly', interval: 1, label: 'Every week' }, { frequency: 'weekly', interval: 2, label: 'Every 2 weeks' },
  { frequency: 'monthly', interval: 1, label: 'Every month' }, { frequency: 'yearly', interval: 1, label: 'Every year' },
];

/** "Every 2 weeks", or '' for a task that does not repeat. */
export function repeatLabel(rule: RecurrenceRule | null | undefined): string {
  if (!rule) return '';
  return rule.interval > 1 ? `Every ${rule.interval} ${UNITS[rule.frequency]}s` : `Every ${UNITS[rule.frequency]}`;
}

/** How often a task repeats. The server makes the next one when this one is done. */
export default function RepeatSheet({ visible, value, onSelect, onClose }: RepeatSheetProps) {
  const { colors } = useAppTheme();
  const handleSelect = (rule: RecurrenceRule | null): void => { onClose(); onSelect(rule); };
  const isCurrent = (choice: { frequency: RecurrenceFrequency; interval: number }): boolean => value?.frequency === choice.frequency && value.interval === choice.interval;
  const isOther = Boolean(value) && !CHOICES.some(isCurrent);
  return (
    <PickerSheet visible={visible} title="Repeat" onClose={onClose}>
      <Text style={{ color: colors.mutedText, fontSize: 14, paddingHorizontal: 16, paddingBottom: 8 }}>The next task is made when this one is done.</Text>
      <PickerRow label="Does not repeat" isSelected={!value} onPress={() => handleSelect(null)} />
      {isOther ? <PickerRow label={repeatLabel(value)} isSelected onPress={onClose} /> : null}
      {CHOICES.map((choice) => <PickerRow key={choice.label} label={choice.label} isSelected={isCurrent(choice)} onPress={() => (isCurrent(choice) ? onClose() : handleSelect({ frequency: choice.frequency, interval: choice.interval, endMode: 'never' }))} />)}
    </PickerSheet>
  );
}
