import { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { AlarmClock, CalendarClock, Trash2, UserRound } from 'lucide-react-native';
import { ProjectButton, ProjectChip, ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import PeopleSheet from '@/components/projectManagement/work/pickers/PeopleSheet';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import type { PickerPerson } from '@/components/projectManagement/work/pickers/pickerPeople';
import DateTimePickerSheet from '@/components/ui/DateTimePickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useTaskReminders } from '@/lib/hooks/useTaskReminders';
import { projectQuickDateRules } from '@/lib/services/ProjectQuickDateRules';
import type { ProjectReminder } from '@/lib/types/projectWork';

export type ReminderSheetProps = {
  visible: boolean;
  currentUserId: string;
  /** The task to be reminded about. Without one it is a personal note with its own title. */
  task?: { projectId: string; taskId: string; title: string; dueDate?: string | null };
  /** The project's people, to remind someone else about the task (joined ones only). */
  people?: readonly PickerPerson[];
  /** A reminder to change. */
  reminder?: ProjectReminder;
  onSaved?: (reminder: ProjectReminder) => void;
  onClose: () => void;
};
type Repeat = ProjectReminder['repeat'];

const REPEATS: { value: Repeat; label: string }[] = [
  { value: 'none', label: 'Once' }, { value: 'daily', label: 'Daily' }, { value: 'weekdays', label: 'Weekdays' }, { value: 'weekly', label: 'Weekly' }, { value: 'monthly', label: 'Monthly' },
];

/** Mounted only while open, so every opening starts fresh. A tap on a time saves the reminder and closes. */
export default function ReminderSheet(props: ReminderSheetProps) {
  return props.visible ? <ReminderSheetContent {...props} /> : null;
}

function ReminderSheetContent({ currentUserId, task, people = [], reminder, onSaved, onClose }: ReminderSheetProps) {
  const { colors } = useAppTheme();
  const [title, setTitle] = useState(reminder?.title ?? '');
  const [repeat, setRepeat] = useState<Repeat>(reminder?.repeat ?? 'none');
  const [userId, setUserId] = useState(reminder?.userId ?? currentUserId);
  const [openPicker, setOpenPicker] = useState<'time' | 'person' | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const projectId = task?.projectId ?? reminder?.projectId ?? '';
  const taskId = task?.taskId ?? reminder?.taskId ?? '';
  const saved = useTaskReminders(projectId, taskId, !reminder);
  const choices = useMemo(() => projectQuickDateRules.reminders(task?.dueDate), [task?.dueDate]);
  const joined = useMemo(() => people.filter((person) => !person.pending), [people]);
  const needsTitle = !taskId;
  const isBlocked = isSaving || (needsTitle && !title.trim());
  const person = joined.find((entry) => entry.id === userId);
  const nameOf = (id: string): string => (id === currentUserId ? '' : people.find((entry) => entry.id === id)?.name ?? 'someone else');

  const handleSave = async (remindAt: number): Promise<void> => {
    if (isBlocked) return;
    setIsSaving(true);
    const result = await saved.save({ ...(reminder ? { id: reminder.id } : {}), title: needsTitle ? title.trim() : task?.title ?? title, note: reminder?.note ?? '', projectId, taskId, remindAt, repeat, userId });
    setIsSaving(false);
    if (!result) return;
    onSaved?.(result);
    onClose();
  };

  return (
    <PickerSheet visible title={reminder ? 'Change reminder' : 'Remind me'} onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled">
        {needsTitle ? <TextInput value={title} onChangeText={setTitle} autoFocus={!reminder} maxLength={200} placeholder="What should we remind you about?" placeholderTextColor={colors.mutedText} accessibilityLabel="Reminder" style={[styles.input, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]} /> : null}

        {saved.isLoading ? <View accessible accessibilityLabel="Loading reminders" style={[styles.skeleton, { backgroundColor: colors.control }]} /> : null}
        {saved.error ? <View style={styles.error}><Text accessibilityRole="alert" style={{ flex: 1, color: colors.destructiveText, fontSize: 14 }}>{saved.error}</Text><ProjectButton label="Retry" variant="secondary" isCompact onPress={saved.retry} /></View> : null}
        {!reminder ? saved.reminders.map((entry) => (
          <View key={entry.id} style={styles.saved}>
            <View style={styles.leading}><AlarmClock size={20} color={colors.accentText} /></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>{projectQuickDateRules.timeLabel(entry.remindAt)}</Text>
              {entry.repeat !== 'none' || nameOf(entry.userId) ? <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 13 }}>{[entry.repeat === 'none' ? '' : REPEATS.find((option) => option.value === entry.repeat)?.label ?? '', nameOf(entry.userId) ? `For ${nameOf(entry.userId)}` : ''].filter(Boolean).join(', ')}</Text> : null}
            </View>
            <ProjectIconButton size={44} accessibilityLabel={`Delete the reminder for ${projectQuickDateRules.timeLabel(entry.remindAt)}`} onPress={() => void saved.remove(entry)}><Trash2 size={18} color={colors.icon} /></ProjectIconButton>
          </View>
        )) : null}

        <View accessibilityRole="radiogroup" accessibilityLabel="Repeat" style={styles.repeats}>
          {REPEATS.map((option) => <ProjectChip key={option.value} label={option.label} isSelected={option.value === repeat} onPress={() => setRepeat(option.value)} />)}
        </View>
        {taskId && joined.length > 1 ? <PickerRow role="button" label={userId === currentUserId ? 'For me' : `For ${person?.name ?? 'someone else'}`} leading={<UserRound size={20} color={colors.icon} />} trailing={<Text style={{ color: colors.accentText, fontSize: 14, fontWeight: '700' }}>Change</Text>} onPress={() => setOpenPicker('person')} /> : null}

        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        {reminder ? <PickerRow role="button" label="Keep the time" leading={<AlarmClock size={20} color={colors.icon} />} trailing={<Text style={{ color: colors.mutedText, fontSize: 14 }}>{projectQuickDateRules.timeLabel(reminder.remindAt)}</Text>} isDisabled={isBlocked || reminder.remindAt <= Date.now()} onPress={() => void handleSave(reminder.remindAt)} /> : null}
        {choices.map((choice) => <PickerRow key={choice.id} role="button" label={choice.label} leading={<AlarmClock size={20} color={colors.icon} />} trailing={<Text style={{ color: colors.mutedText, fontSize: 14 }}>{projectQuickDateRules.timeLabel(choice.at)}</Text>} isDisabled={isBlocked} onPress={() => void handleSave(choice.at)} />)}
        <PickerRow role="button" label="Choose a date and time" leading={<CalendarClock size={20} color={colors.icon} />} trailing={isSaving ? <ActivityIndicator size="small" color={colors.accent} /> : undefined} isDisabled={isBlocked} onPress={() => setOpenPicker('time')} />
      </ScrollView>

      {openPicker === 'time' ? <DateTimePickerSheet visible title="Remind me" mode="datetime" value={reminder ? new Date(reminder.remindAt) : null} minimumDate={new Date()} onConfirm={(date) => { setOpenPicker(null); void handleSave(date.getTime()); }} onClose={() => setOpenPicker(null)} /> : null}
      <PeopleSheet visible={openPicker === 'person'} title="Who to remind" people={joined} currentUserId={currentUserId} selectedIds={[userId]} isMultiple={false} onChange={([id]) => setUserId(id ?? currentUserId)} onClose={() => setOpenPicker(null)} />
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 48, marginHorizontal: 16, marginVertical: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 },
  skeleton: { height: 40, marginHorizontal: 16, marginVertical: 4, borderRadius: 12 },
  error: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  saved: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: 16, paddingRight: 8 },
  leading: { width: 32, alignItems: 'center' },
  repeats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 8, marginHorizontal: 16 },
});
