import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { AlarmClock, CalendarClock, Pencil, Repeat, Trash2 } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import DateTimePickerSheet from '@/components/ui/DateTimePickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectQuickDateRules } from '@/lib/services/ProjectQuickDateRules';
import type { ProjectReminder } from '@/lib/types/projectWork';
import { afterModalClose } from '@/lib/utils/afterModalClose';

type SnoozeSheetProps = {
  reminder: ProjectReminder | null;
  onSnooze: (reminder: ProjectReminder, remindAt: number) => void;
  /** Only for the person who made it. */
  onEdit?: (reminder: ProjectReminder) => void;
  onStopRepeating: (reminder: ProjectReminder) => void;
  onDelete: (reminder: ProjectReminder) => void;
  onClose: () => void;
};

/** Remind me later, change or delete one reminder. */
export default function SnoozeSheet(props: SnoozeSheetProps) {
  return props.reminder ? <SnoozeContent {...props} reminder={props.reminder} /> : null;
}

function SnoozeContent({ reminder, onSnooze, onEdit, onStopRepeating, onDelete, onClose }: SnoozeSheetProps & { reminder: ProjectReminder }) {
  const { colors } = useAppTheme();
  const [isChoosing, setIsChoosing] = useState(false);
  const choices = useMemo(() => projectQuickDateRules.reminders(null), []);
  const handleSnooze = (remindAt: number): void => { onClose(); onSnooze(reminder, remindAt); };
  return (
    <PickerSheet visible title="Remind me later" onClose={onClose}>
      <ScrollView>
        <Text numberOfLines={2} style={[styles.name, { color: colors.mutedText }]}>{reminder.title}</Text>
        {choices.map((choice) => <PickerRow key={choice.id} role="button" label={choice.label} leading={<AlarmClock size={20} color={colors.icon} />} trailing={<Text style={{ color: colors.mutedText, fontSize: 14 }}>{projectQuickDateRules.timeLabel(choice.at)}</Text>} onPress={() => handleSnooze(choice.at)} />)}
        <PickerRow role="button" label="Choose a date and time" leading={<CalendarClock size={20} color={colors.icon} />} onPress={() => setIsChoosing(true)} />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        {onEdit ? <PickerRow role="button" label="Change reminder" leading={<Pencil size={20} color={colors.icon} />} onPress={() => { onClose(); afterModalClose(() => onEdit(reminder)); }} /> : null}
        {reminder.repeat !== 'none' ? <PickerRow role="button" label="Stop repeating" detail="Ends this reminder" leading={<Repeat size={20} color={colors.icon} />} onPress={() => { onClose(); onStopRepeating(reminder); }} /> : null}
        <PickerRow role="button" label="Delete reminder" leading={<Trash2 size={20} color={colors.destructive} />} onPress={() => { onClose(); afterModalClose(() => onDelete(reminder)); }} />
      </ScrollView>
      {isChoosing ? <DateTimePickerSheet visible title="Remind me" mode="datetime" value={null} minimumDate={new Date()} onConfirm={(date) => { setIsChoosing(false); handleSnooze(date.getTime()); }} onClose={() => setIsChoosing(false)} /> : null}
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  name: { paddingHorizontal: 16, paddingBottom: 8, fontSize: 14, lineHeight: 20 },
  divider: { height: StyleSheet.hairlineWidth, marginHorizontal: 16, marginVertical: 8 },
});
