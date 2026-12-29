import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { AlarmClock, Bell, ChevronRight, Circle, MoreHorizontal } from 'lucide-react-native';
import { PROJECT_RIPPLE, ProjectEmptyState, ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import AlertSettingsSheet, { alertLeadLabel } from '@/components/projectManagement/work/home/AlertSettingsSheet';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import ReminderSheet from '@/components/projectManagement/work/pickers/ReminderSheet';
import SnoozeSheet from '@/components/projectManagement/work/home/SnoozeSheet';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useProjectAlerts } from '@/lib/hooks/useProjectAlerts';
import type { MyWorkActions } from '@/lib/hooks/useMyWork';
import { projectQuickDateRules } from '@/lib/services/ProjectQuickDateRules';
import type { ProjectReminder, WorkProject } from '@/lib/types/projectWork';

type RemindersSheetProps = {
  visible: boolean;
  reminders: ProjectReminder[];
  projects: WorkProject[];
  currentUserId: string;
  actions: Pick<MyWorkActions, 'showReminder' | 'finishReminder' | 'stopRepeating' | 'snoozeReminder' | 'deleteReminder'>;
  onOpenTask: (projectId: string, taskId: string) => void;
  onClose: () => void;
};

const REPEAT_LABELS: { [repeat in ProjectReminder['repeat']]: string } = { none: '', daily: 'Every day', weekdays: 'Every weekday', weekly: 'Every week', monthly: 'Every month' };

/** Everything this person is to be reminded about, soonest first. A tap opens its task, or the note to change it. */
export default function RemindersSheet({ visible, reminders, projects, currentUserId, actions, onOpenTask, onClose }: RemindersSheetProps) {
  const { colors } = useAppTheme();
  const [editing, setEditing] = useState<ProjectReminder | 'new' | null>(null);
  const [menuReminder, setMenuReminder] = useState<ProjectReminder | null>(null);
  const [deleting, setDeleting] = useState<ProjectReminder | null>(null);
  const now = Date.now();

  const handleOpen = (reminder: ProjectReminder): void => {
    if (reminder.taskId) { onClose(); onOpenTask(reminder.projectId, reminder.taskId); return; }
    if (reminder.createdBy === currentUserId) setEditing(reminder);
    else setMenuReminder(reminder);
  };
  const renderReminder = ({ item }: { item: ProjectReminder }) => {
    const isPast = item.remindAt <= now;
    const details = [projectQuickDateRules.timeLabel(item.remindAt), REPEAT_LABELS[item.repeat], projects.find((project) => project.projectId === item.projectId)?.name ?? ''].filter(Boolean).join(' · ');
    return (
      <View style={styles.row}>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: false }} accessibilityLabel={`Done with ${item.title}`} onPress={() => void actions.finishReminder(item)} android_ripple={{ ...PROJECT_RIPPLE, borderless: true }} style={styles.check}>
          <Circle size={24} color={colors.mutedText} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`${item.title}, ${details}${isPast ? ', waiting for you' : ''}`} accessibilityHint={item.taskId ? 'Opens the task' : 'Changes the reminder'} onPress={() => handleOpen(item)} android_ripple={PROJECT_RIPPLE} style={styles.body}>
          <Text numberOfLines={2} style={{ color: colors.text, fontSize: 16, lineHeight: 22, fontWeight: '600' }}>{item.title}</Text>
          <Text numberOfLines={1} style={{ color: isPast ? colors.destructiveText : colors.mutedText, fontSize: 13 }}>{details}</Text>
        </Pressable>
        <ProjectIconButton size={48} accessibilityLabel={`Snooze or change ${item.title}`} onPress={() => setMenuReminder(item)}><MoreHorizontal size={20} color={colors.icon} /></ProjectIconButton>
      </View>
    );
  };

  return (
    <PickerSheet visible={visible} title="Reminders" onClose={onClose} actionLabel="Add" onAction={() => setEditing('new')} isTall>
      <View style={styles.list}>
        <FlashList
          data={reminders}
          keyExtractor={(reminder) => reminder.id}
          renderItem={renderReminder}
          ListEmptyComponent={<ProjectEmptyState icon={<AlarmClock size={32} color={colors.mutedText} />} title="No reminders" hint="Add one for yourself here, or from any task." actionLabel="Add a reminder" onAction={() => setEditing('new')} />}
        />
      </View>
      <AlertsRow />
      <SnoozeSheet
        reminder={menuReminder}
        onSnooze={(reminder, remindAt) => void actions.snoozeReminder(reminder, remindAt)}
        onEdit={menuReminder?.createdBy === currentUserId ? setEditing : undefined}
        onStopRepeating={(reminder) => void actions.stopRepeating(reminder)}
        onDelete={setDeleting}
        onClose={() => setMenuReminder(null)}
      />
      <ReminderSheet visible={editing !== null} currentUserId={currentUserId} reminder={editing === 'new' || editing === null ? undefined : editing} onSaved={actions.showReminder} onClose={() => setEditing(null)} />
      <CustomModal visible={deleting !== null} type="danger" title="Delete reminder?" message={`"${deleting?.title ?? ''}" is deleted${deleting && deleting.repeat !== 'none' ? ' and will not come again' : ''}.`} confirmText="Delete" cancelText="Keep"
        onConfirm={() => { const reminder = deleting; setDeleting(null); if (reminder) void actions.deleteReminder(reminder); }} onCancel={() => setDeleting(null)} onClose={() => setDeleting(null)} />
    </PickerSheet>
  );
}

/** When this person hears about their own tasks; its own line because it is not one of the reminders above. */
function AlertsRow() {
  const { colors } = useAppTheme();
  const [isOpen, setIsOpen] = useState(false);
  const { settings, retry } = useProjectAlerts();
  return (
    <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }}>
      <PickerRow role="button" label="Alerts for my tasks" detail={settings ? alertLeadLabel(settings.dueLeadMinutes) : undefined} leading={<Bell size={20} color={colors.icon} />} trailing={<ChevronRight size={20} color={colors.icon} />} onPress={() => setIsOpen(true)} />
      <AlertSettingsSheet visible={isOpen} onClose={() => { setIsOpen(false); retry(); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4 },
  check: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, minWidth: 0, minHeight: 56, justifyContent: 'center', gap: 4, paddingVertical: 8 },
});
