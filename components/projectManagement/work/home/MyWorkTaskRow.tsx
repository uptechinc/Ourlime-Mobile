import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CalendarDays, Check, Circle, CheckCircle2, ListChecks, RotateCcw } from 'lucide-react-native';
import { projectColorHex } from '@/components/projectManagement/projectColors';
import { PRIORITY_OPTIONS } from '@/components/projectManagement/projectFormat';
import { PROJECT_ACTION_GREEN, PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import SwipeRow, { RESCHEDULE_BLUE } from '@/components/projectManagement/work/SwipeRow';
import PriorityFlag from '@/components/projectManagement/work/pickers/PriorityFlag';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { WorkTask } from '@/lib/types/projectWork';

type MyWorkTaskRowProps = {
  task: WorkTask;
  /** The date, when the group above does not already say it. */
  dueText: string;
  isOverdue: boolean;
  /** Who has it, for tasks given to others. */
  peopleText: string;
  onOpen: (task: WorkTask) => void;
  /** Finishes an open task, reopens a finished one. */
  onToggle: (task: WorkTask) => void;
  /** Opens the date picker. */
  onReschedule: (task: WorkTask) => void;
};

/** One task: tap to open, tap the circle or swipe right to finish it, swipe left to change its date. */
function MyWorkTaskRow({ task, dueText, isOverdue, peopleText, onOpen, onToggle, onReschedule }: MyWorkTaskRowProps) {
  const { colors } = useAppTheme();
  const isDone = task.status === 'done';
  const isUrgent = !isDone && (task.priority === 'urgent' || task.priority === 'high');
  const priorityLabel = PRIORITY_OPTIONS.find((option) => option.value === task.priority)?.label ?? '';
  const statusText = task.status === 'todo' || isDone ? '' : task.statusName;
  const details = [task.projectName, peopleText, statusText].filter(Boolean).join(' · ');
  const label = [task.title, isOverdue ? 'overdue' : '', dueText, details, isUrgent ? `${priorityLabel} priority` : '', task.subtasksTotal > 0 ? `${task.subtasksDone} of ${task.subtasksTotal} steps done` : ''].filter(Boolean).join(', ');
  return (
    <SwipeRow
      isEnabled={task.canEdit}
      onRight={{ label: isDone ? 'Reopen' : 'Finish', color: PROJECT_ACTION_GREEN, icon: isDone ? <RotateCcw size={20} color="#ffffff" /> : <Check size={20} color="#ffffff" />, onSwipe: () => onToggle(task) }}
      onLeft={{ label: 'Date', color: RESCHEDULE_BLUE, icon: <CalendarDays size={20} color="#ffffff" />, onSwipe: () => onReschedule(task) }}
    >
      <View style={[styles.row, { backgroundColor: colors.canvas }]}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={isDone ? `Reopen ${task.title}` : `Finish ${task.title}`}
          accessibilityState={{ checked: isDone, disabled: !task.canEdit }}
          disabled={!task.canEdit}
          onPress={() => onToggle(task)}
          android_ripple={{ ...PROJECT_RIPPLE, borderless: true }}
          style={[styles.check, { opacity: task.canEdit ? 1 : 0.4 }]}
        >
          {isDone ? <CheckCircle2 size={24} color={colors.accentText} /> : <Circle size={24} color={colors.mutedText} />}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint="Opens the task" onPress={() => onOpen(task)} android_ripple={PROJECT_RIPPLE} style={styles.body}>
          <View style={styles.line}>
            <Text numberOfLines={2} style={[styles.title, { color: isDone ? colors.mutedText : colors.text }]}>{task.title}</Text>
            {isUrgent ? <View style={styles.flag}><PriorityFlag priority={task.priority} size={16} /></View> : null}
          </View>
          <View style={styles.meta}>
            <View style={[styles.dot, { backgroundColor: projectColorHex(task.projectColor) }]} />
            <Text numberOfLines={1} style={[styles.metaText, { flexShrink: 1, color: colors.mutedText }]}>{details}</Text>
            {task.subtasksTotal > 0 && !isDone ? <View style={styles.steps}><ListChecks size={14} color={colors.mutedText} /><Text style={[styles.metaText, { color: colors.mutedText }]}>{task.subtasksDone}/{task.subtasksTotal}</Text></View> : null}
            {dueText ? <Text style={[styles.metaText, styles.due, { color: isOverdue ? colors.destructiveText : colors.secondaryText }]}>{dueText}</Text> : null}
          </View>
        </Pressable>
      </View>
    </SwipeRow>
  );
}

export default memo(MyWorkTaskRow);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', paddingLeft: 4, paddingRight: 16 },
  check: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, minWidth: 0, minHeight: 56, justifyContent: 'center', gap: 4, paddingVertical: 8 },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  title: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '600' },
  flag: { marginTop: 3 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  metaText: { fontSize: 13, lineHeight: 18 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  steps: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  due: { marginLeft: 'auto', fontWeight: '600' },
});
