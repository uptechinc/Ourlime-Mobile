import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { format, isValid, parseISO } from 'date-fns';
import Icon from 'react-native-vector-icons/Feather';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GroupTaskLink } from '@/lib/types/groupChat';

type TaskLinkContentProps = {
  task: GroupTaskLink;
  isOwn: boolean;
  /** Opens the message menu. */
  onLongPress?: () => void;
};

/** "Omar · Due 3 Jan", as far as it was filled in when the task was shared. */
function describeTask({ assigneeName, dueDate }: GroupTaskLink): string {
  const day = dueDate ? parseISO(dueDate) : null;
  return [assigneeName, day && isValid(day) ? `Due ${format(day, 'd MMM')}` : ''].filter(Boolean).join(' · ');
}

/** A project task inside a message bubble. */
export default function TaskLinkContent({ task, isOwn, onLongPress }: TaskLinkContentProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const text = isOwn ? '#ffffff' : colors.text;
  const quiet = isOwn ? 'rgba(255,255,255,0.85)' : colors.mutedText;
  const details = describeTask(task);
  return (
    <View style={styles.link}>
      <View style={styles.task}>
        <Icon name="check-square" size={20} color={isOwn ? '#ffffff' : colors.accentText} />
        <View style={styles.copy}>
          <Text numberOfLines={1} style={[styles.kind, { color: quiet }]}>{task.projectName ? `Task in ${task.projectName}` : 'Task'}</Text>
          <Text numberOfLines={3} style={[styles.title, { color: text }]}>{task.title}</Text>
          {details ? <Text numberOfLines={2} style={[styles.details, { color: quiet }]}>{details}</Text> : null}
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open task ${task.title}`}
        onPress={() => router.push({ pathname: '/projectManagement/[id]', params: { id: task.projectId, tab: 'tasks', task: task.taskId } })}
        onLongPress={onLongPress}
        style={styles.open}
      >
        <Text style={[styles.openText, { color: isOwn ? '#ffffff' : colors.accentText }]}>Open task</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  link: { width: 240, maxWidth: '100%' },
  task: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { flex: 1, minWidth: 0 },
  kind: { fontSize: 12 },
  title: { fontSize: 15, lineHeight: 20, fontWeight: '600' },
  details: { fontSize: 13, marginTop: 2 },
  open: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  openText: { fontSize: 14, fontWeight: '700' },
});
