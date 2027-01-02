import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CalendarPlus } from 'lucide-react-native';
import { PROJECT_CARD, PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { Task } from '@/lib/types/project';

const TASKS_SHOWN = 8;

type UndatedTaskListProps = {
  tasks: readonly Task[];
  canEditTask: (task: Task) => boolean;
  onOpenTask: (task: Task) => void;
  /** Opens the due date picker. */
  onSetDate: (task: Task) => void;
  /** Something to say under a title, such as what the task waits on. */
  noteOf?: (task: Task) => string;
};

/** Work without a date yet, each with a date to pick. Takes no room when there is none. */
export default function UndatedTaskList({ tasks, canEditTask, onOpenTask, onSetDate, noteOf }: UndatedTaskListProps) {
  const { colors } = useAppTheme();
  const [isShowingAll, setIsShowingAll] = useState(false);
  if (tasks.length === 0) return null;
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Text accessibilityRole="header" accessibilityLabel={`No date, ${tasks.length} ${tasks.length === 1 ? 'task' : 'tasks'}`} style={[styles.heading, { color: colors.text }]}>No date <Text style={{ color: colors.mutedText, fontWeight: '600' }}>{tasks.length}</Text></Text>
      {(isShowingAll ? tasks : tasks.slice(0, TASKS_SHOWN)).map((task, index) => {
        const note = noteOf?.(task) ?? '';
        return (
          <View key={task.id} style={[styles.row, { borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
            <Pressable onPress={() => onOpenTask(task)} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityLabel={`${task.title}. No date.${note ? ` ${note}` : ''} Opens the task`} style={styles.title}>
              <Text numberOfLines={1} style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>{task.title}</Text>
              {note ? <Text style={{ color: colors.mutedText, fontSize: 12 }}>{note}</Text> : null}
            </Pressable>
            {canEditTask(task) ? (
              <Pressable onPress={() => onSetDate(task)} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityLabel={`Set a due date for ${task.title}`} style={styles.action}>
                <CalendarPlus size={18} color={colors.accentText} />
                <Text style={{ color: colors.accentText, fontSize: 14, fontWeight: '700' }}>Set date</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {tasks.length > TASKS_SHOWN ? (
        <Pressable onPress={() => setIsShowingAll(!isShowingAll)} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityState={{ expanded: isShowingAll }} style={styles.more}>
          <Text style={{ color: colors.accentText, fontSize: 14, fontWeight: '700' }}>{isShowingAll ? 'Show fewer' : `Show all ${tasks.length}`}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: PROJECT_CARD.borderRadius, borderWidth: 1, overflow: 'hidden' },
  heading: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4, fontSize: 16, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, minWidth: 0, minHeight: 48, justifyContent: 'center', paddingLeft: 16, paddingRight: 8, paddingVertical: 8 },
  action: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16 },
  more: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16 },
});
