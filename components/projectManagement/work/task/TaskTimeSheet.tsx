import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pause, Play } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import { formatCalendarDate, formatDuration, toCalendarString } from '@/components/projectManagement/projectFormat';
import DateTimeField from '@/components/ui/DateTimeField';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectOperationsService, TIME_NOTE_LIMIT } from '@/lib/services/ProjectOperationsService';
import { projectService } from '@/lib/services/ProjectService';
import { projectWorkErrorMessage } from '@/lib/services/ProjectWorkService';
import type { ActiveTaskTimer, ProjectTimeEntry, Task } from '@/lib/types/project';

type TaskTimeSheetProps = { visible: boolean; projectId: string; task: Task; currentUserId: string; canWrite: boolean; activeTimer: ActiveTaskTimer | null; onClose: () => void };
type LogState = { status: 'loading' | 'ready' | 'failed'; entries: ProjectTimeEntry[] };

/** Mounted only while open: the person's own time on the task, a timer and adding minutes by hand. */
export default function TaskTimeSheet(props: TaskTimeSheetProps) {
  return props.visible ? <TaskTimeContent {...props} /> : null;
}

function TaskTimeContent({ projectId, task, currentUserId, canWrite, activeTimer, onClose }: TaskTimeSheetProps) {
  const { colors } = useAppTheme();
  const [log, setLog] = useState<LogState>({ status: 'loading', entries: [] });
  const [version, setVersion] = useState(0);
  const [minutesInput, setMinutesInput] = useState('');
  const [day, setDay] = useState(() => new Date());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<'timer' | 'minutes' | null>(null);
  const isRunningHere = activeTimer?.taskId === task.id && activeTimer.projectId === projectId;

  useEffect(() => {
    let active = true;
    projectOperationsService.listOwnTime(projectId)
      .then((entries) => { if (active) setLog({ status: 'ready', entries: entries.filter((entry) => entry.taskId === task.id && entry.status === 'active') }); })
      .catch((error: unknown) => {
        console.warn('[TaskTimeSheet.load] Error:', error instanceof Error ? error.message : 'time not loaded');
        if (active) setLog((current) => ({ ...current, status: 'failed' }));
      });
    return () => { active = false; };
  }, [projectId, task.id, version]);

  // Older entries were kept inside the task; only this person's are shown.
  const rows = [
    ...log.entries.map((entry) => ({ id: entry.id, note: entry.note, date: entry.date, minutes: entry.minutes })),
    ...task.timeEntries.filter((entry) => entry.userId === currentUserId).map((entry) => ({ id: `legacy_${entry.id}`, note: entry.description, date: entry.date, minutes: entry.duration || 0 })),
  ].sort((first, second) => second.date.localeCompare(first.date));

  const run = async (kind: 'timer' | 'minutes', action: () => Promise<void>): Promise<void> => {
    if (busy) return;
    setBusy(kind);
    try {
      await action();
      setVersion((value) => value + 1);
    } catch (error: unknown) {
      toast.error(projectWorkErrorMessage(error, 'Your time was not saved. Try again.'));
    } finally {
      setBusy(null);
    }
  };
  const handleTimer = (): Promise<void> => run('timer', async () => {
    if (!isRunningHere) { await projectService.startTimer(projectId, task); return; }
    const minutes = await projectService.stopTimer(projectId, task.id, activeTimer.startedAt);
    toast.success(minutes > 0 ? `Added ${formatDuration(minutes)}.` : 'Under a minute, so nothing was added.');
  });
  const handleAddMinutes = async (): Promise<void> => {
    const minutes = Number(minutesInput);
    if (!Number.isSafeInteger(minutes) || minutes <= 0 || minutes > 1440) { toast.error('Enter whole minutes from 1 to 1440.'); return; }
    const date = toCalendarString(day);
    if (date > toCalendarString(new Date())) { toast.error('Choose today or an earlier day.'); return; }
    await run('minutes', async () => { await projectOperationsService.logTime(projectId, task.id, minutes, date, note); setMinutesInput(''); setNote(''); });
  };

  return (
    <PickerSheet visible title="Your time" onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {log.status === 'loading' ? <View accessible accessibilityLabel="Loading your time" style={[styles.skeleton, { backgroundColor: colors.control }]} /> : <Text style={{ color: colors.text, fontSize: 24, fontWeight: '800' }}>{formatDuration(rows.reduce((total, row) => total + row.minutes, 0))}</Text>}
        {log.status === 'failed' ? <View style={styles.row}><Text accessibilityRole="alert" style={{ flex: 1, color: colors.destructiveText, fontSize: 14 }}>Your time log could not be loaded.</Text><ProjectButton label="Retry" variant="secondary" isCompact onPress={() => { setLog({ status: 'loading', entries: [] }); setVersion((value) => value + 1); }} /></View> : null}
        {canWrite || isRunningHere ? (
          <ProjectButton
            label={isRunningHere ? 'Stop timer' : 'Start timer'}
            variant={isRunningHere ? 'danger' : 'primary'}
            icon={isRunningHere ? <Pause size={18} color={colors.destructiveText} /> : <Play size={18} color="#ffffff" />}
            isBusy={busy === 'timer'}
            isDisabled={activeTimer !== null && !isRunningHere}
            onPress={() => void handleTimer()}
          />
        ) : null}
        {isRunningHere ? <Text style={{ color: colors.mutedText, fontSize: 14 }}>Running since {activeTimer.startedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.</Text> : activeTimer ? <Text style={{ color: colors.mutedText, fontSize: 14 }}>A timer is running on another task. Stop that one first.</Text> : null}
        {canWrite ? (
          <>
            <View style={styles.row}>
              <TextInput value={minutesInput} onChangeText={setMinutesInput} onSubmitEditing={() => void handleAddMinutes()} keyboardType="number-pad" maxLength={4} placeholder="Minutes" placeholderTextColor={colors.mutedText} accessibilityLabel="Minutes to add" style={[styles.input, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]} />
              <ProjectButton label="Add" variant="secondary" isBusy={busy === 'minutes'} isDisabled={!minutesInput.trim()} onPress={() => void handleAddMinutes()} />
            </View>
            <DateTimeField label="Day" mode="date" placeholder="Today" value={day} maximumDate={new Date()} onChange={setDay} labelStyle={{ fontSize: 13 }} />
            <TextInput value={note} onChangeText={setNote} maxLength={TIME_NOTE_LIMIT} placeholder="Note (only you see it)" placeholderTextColor={colors.mutedText} accessibilityLabel="Note, only you see it" style={[styles.input, styles.noteInput, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]} />
          </>
        ) : null}
        {rows.map((row) => (
          <View key={row.id} style={[styles.row, styles.entry]}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: colors.text, fontSize: 15 }}>{formatCalendarDate(row.date, 'No date')}</Text>
              {row.note ? <Text numberOfLines={2} style={{ color: colors.mutedText, fontSize: 13 }}>{row.note}</Text> : null}
            </View>
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{formatDuration(row.minutes)}</Text>
          </View>
        ))}
        <Text style={{ color: colors.mutedText, fontSize: 13 }}>Only you see this. Correct entries in Time log, in the project menu.</Text>
      </ScrollView>
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  content: { gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  skeleton: { width: 96, height: 28, borderRadius: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  entry: { minHeight: 44 },
  input: { flex: 1, minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 },
  noteInput: { flex: 0 },
});
