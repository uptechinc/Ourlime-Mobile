import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PROJECT_CARD, PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import StatusMark from '@/components/projectManagement/work/pickers/StatusMark';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import type { Task, WorkflowStatus } from '@/lib/types/project';
import { statusOfTask } from '@/lib/types/projectWork';

export type TaskDateKind = 'startDate' | 'dueDate';
type TaskDateTableProps = {
  tasks: readonly Task[];
  markers: readonly { id: string; label: string; date: string; kindName: string }[];
  workflow: readonly WorkflowStatus[];
  today: string;
  canEditTask: (task: Task) => boolean;
  onOpenTask: (task: Task) => void;
  onPickDate: (task: Task, kind: TaskDateKind) => void;
};

/** Every start and due date as text; tap a date to change it. */
export default function TaskDateTable({ tasks, markers, workflow, today, canEditTask, onOpenTask, onPickDate }: TaskDateTableProps) {
  const { colors } = useAppTheme();
  if (tasks.length === 0 && markers.length === 0) return <Text style={{ color: colors.mutedText, fontSize: 14 }}>No tasks to show.</Text>;
  const head = [styles.date, { color: colors.mutedText, fontSize: 12, fontWeight: '700' as const, textAlign: 'center' as const }];
  const line = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border };
  const dateCell = (task: Task, kind: TaskDateKind) => {
    const value = kind === 'startDate' ? task.startDate : task.dueDate;
    const name = kind === 'startDate' ? 'Start' : 'Due';
    const isOverdue = kind === 'dueDate' && projectInsightRules.isOverdue(task, today);
    const canEdit = canEditTask(task);
    return (
      <Pressable disabled={!canEdit} onPress={() => onPickDate(task, kind)} android_ripple={PROJECT_RIPPLE} accessibilityRole={canEdit ? 'button' : 'text'} accessibilityLabel={`${name} date of ${task.title}: ${value ? projectInsightRules.shortDate(value) : 'none'}${isOverdue ? ', overdue' : ''}${canEdit ? '. Change' : ''}`} style={[styles.date, styles.dateButton]}>
        <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '600', color: isOverdue ? colors.destructiveText : value ? colors.text : colors.mutedText }}>{value ? projectInsightRules.shortDate(value) : canEdit ? 'Set' : 'None'}</Text>
      </Pressable>
    );
  };
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.head}>
        <Text style={[styles.headTitle, { color: colors.mutedText }]}>Task</Text>
        <Text style={head}>Start</Text>
        <Text style={head}>Due</Text>
      </View>
      {markers.map((marker) => (
        <View key={marker.id} accessible accessibilityLabel={`${marker.kindName} ${marker.label}, due ${projectInsightRules.shortDate(marker.date)}`} style={[styles.row, line]}>
          <View style={styles.title}>
            <Text numberOfLines={1} style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>{marker.label}</Text>
            <Text style={{ color: colors.mutedText, fontSize: 12 }}>{marker.kindName}</Text>
          </View>
          <Text style={[styles.date, { color: colors.text, fontSize: 13, fontWeight: '600', textAlign: 'center' }]}>{projectInsightRules.shortDate(marker.date)}</Text>
        </View>
      ))}
      {tasks.map((task) => {
        const status = statusOfTask(workflow, task);
        return (
          <View key={task.id} style={[styles.row, line]}>
            <Pressable onPress={() => onOpenTask(task)} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityLabel={`${task.title}, ${status.name}. Opens the task`} style={[styles.title, styles.titleButton]}>
              <StatusMark status={status} size={16} />
              <Text numberOfLines={2} style={{ flex: 1, color: colors.text, fontSize: 14, fontWeight: '600' }}>{task.title}</Text>
            </Pressable>
            {dateCell(task, 'startDate')}
            {dateCell(task, 'dueDate')}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: PROJECT_CARD.borderRadius, borderWidth: 1, overflow: 'hidden' },
  head: { minHeight: 36, flexDirection: 'row', alignItems: 'center' },
  headTitle: { flex: 1, paddingLeft: 16, fontSize: 12, fontWeight: '700' },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, minWidth: 0, minHeight: 48, justifyContent: 'center', paddingLeft: 16, paddingRight: 4, paddingVertical: 4 },
  titleButton: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  date: { width: 84 },
  dateButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
});
