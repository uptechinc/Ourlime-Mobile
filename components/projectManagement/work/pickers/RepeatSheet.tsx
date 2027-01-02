import { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import CustomRepeatForm from '@/components/projectManagement/work/pickers/CustomRepeatForm';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectRepeatRules } from '@/lib/services/ProjectRepeatRules';
import type { RecurrenceFrequency, RecurrenceRule } from '@/lib/types/project';

type RepeatSheetProps = { visible: boolean; value: RecurrenceRule | null | undefined; onSelect: (rule: RecurrenceRule | null) => void; onClose: () => void };

const CHOICES: { frequency: RecurrenceFrequency; interval: number; label: string }[] = [
  { frequency: 'daily', interval: 1, label: 'Every day' }, { frequency: 'weekly', interval: 1, label: 'Every week' }, { frequency: 'weekly', interval: 2, label: 'Every 2 weeks' },
  { frequency: 'monthly', interval: 1, label: 'Every month' }, { frequency: 'yearly', interval: 1, label: 'Every year' },
];

/** "Every 2 weeks, until Jan 5", or '' for a task that does not repeat. */
export const repeatLabel = (rule: RecurrenceRule | null | undefined): string => projectRepeatRules.label(rule);

/** How often a task repeats. The server makes the next one when this one is done. */
export default function RepeatSheet({ visible, value, onSelect, onClose }: RepeatSheetProps) {
  const { colors } = useAppTheme();
  const [isCustom, setIsCustom] = useState(false);
  const handleClose = (): void => { setIsCustom(false); onClose(); };
  const handleSelect = (rule: RecurrenceRule | null): void => { handleClose(); onSelect(rule); };
  const isCurrent = (choice: { frequency: RecurrenceFrequency; interval: number }): boolean => value?.endMode === 'never' && value.frequency === choice.frequency && value.interval === choice.interval;
  const isOther = Boolean(value) && !CHOICES.some(isCurrent);
  return (
    <PickerSheet visible={visible} title="Repeat" onClose={handleClose}>
      <Text style={{ color: colors.mutedText, fontSize: 14, paddingHorizontal: 16, paddingBottom: 8 }}>The next task is made when this one is done.</Text>
      {isCustom ? <CustomRepeatForm value={value} onSave={handleSelect} /> : (
        <ScrollView>
          <PickerRow label="Does not repeat" isSelected={!value} onPress={() => handleSelect(null)} />
          {CHOICES.map((choice) => <PickerRow key={choice.label} label={choice.label} isSelected={isCurrent(choice)} onPress={() => (isCurrent(choice) ? handleClose() : handleSelect({ frequency: choice.frequency, interval: choice.interval, endMode: 'never' }))} />)}
          <PickerRow label={isOther ? repeatLabel(value) : 'Custom'} detail={isOther ? 'Tap to change' : undefined} isSelected={isOther} onPress={() => setIsCustom(true)} />
        </ScrollView>
      )}
    </PickerSheet>
  );
}
