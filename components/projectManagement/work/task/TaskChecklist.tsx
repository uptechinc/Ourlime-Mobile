import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { CalendarDays, CheckSquare, Plus, Square, Trash2, UserPlus } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { PROJECT_GUTTER, PROJECT_RIPPLE, ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import { TaskSection } from '@/components/projectManagement/work/task/TaskParts';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useSaveOnLeave } from '@/lib/hooks/useSaveOnLeave';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { isPendingSubTask } from '@/lib/services/ProjectTaskOverlay';
import type { SubTask, SubTaskUpdate, Task, TeamMember } from '@/lib/types/project';

type TaskChecklistProps = {
  task: Task;
  memberById: ReadonlyMap<string, TeamMember>;
  canWrite: boolean;
  writeBlockedReason: string;
  onAdd: (title: string) => Promise<boolean>;
  onUpdate: (subTaskId: string, updates: SubTaskUpdate) => void;
  onDelete: (subTaskId: string) => void;
  onPickPerson: (subTask: SubTask) => void;
  onPickDate: (subTask: SubTask) => void;
};
const FIRST_SHOWN = 50;

/** The task's small steps: tick, rename, give to someone, date and delete. */
export default function TaskChecklist({ task, memberById, canWrite, writeBlockedReason, onAdd, onUpdate, onDelete, onPickPerson, onPickDate }: TaskChecklistProps) {
  const { colors } = useAppTheme();
  const [newSubtask, setNewSubtask] = useState('');
  const [editing, setEditing] = useState<{ id: string; title: string } | null>(null);
  const [isShowingAll, setIsShowingAll] = useState(false);
  const today = projectInsightRules.today();
  const done = task.subTasks.filter((subTask) => subTask.completed).length;
  const shown = isShowingAll ? task.subTasks : task.subTasks.slice(0, FIRST_SHOWN);

  const handleAddSubtask = async (): Promise<void> => {
    if (!canWrite) { toast.error(writeBlockedReason); return; }
    const title = newSubtask.trim();
    if (!title) return;
    // Cleared at once so the next one can be typed; it comes back if this one was not saved.
    setNewSubtask('');
    if (!await onAdd(title)) setNewSubtask((current) => current || title);
  };
  const handleSaveTitle = (subTask: SubTask): void => {
    const title = editing?.title.trim() ?? '';
    setEditing(null);
    if (title && title !== subTask.title) onUpdate(subTask.id, { title });
  };
  useSaveOnLeave(() => {
    const renamed = task.subTasks.find((subTask) => subTask.id === editing?.id);
    if (renamed) handleSaveTitle(renamed);
    if (canWrite) void handleAddSubtask();
  });

  const renderItem = (subTask: SubTask) => {
    const canChange = canWrite && !isPendingSubTask(subTask);
    const due = projectInsightRules.dueLabel(subTask.dueDate, today, subTask.completed);
    const person = subTask.assignee ? memberById.get(subTask.assignee) : undefined;
    const isEditing = editing?.id === subTask.id;
    return (
      <View key={subTask.id} style={styles.item}>
        <Pressable accessibilityRole="checkbox" accessibilityLabel={subTask.title} accessibilityState={{ checked: subTask.completed, disabled: !canChange }} disabled={!canChange} onPress={() => onUpdate(subTask.id, { completed: !subTask.completed })} android_ripple={{ ...PROJECT_RIPPLE, borderless: true }} style={styles.check}>
          {subTask.completed ? <CheckSquare size={22} color={colors.accentText} /> : <Square size={22} color={colors.mutedText} />}
        </Pressable>
        {isEditing ? (
          <>
            <TextInput value={editing.title} onChangeText={(title) => setEditing({ id: subTask.id, title })} autoFocus maxLength={500} returnKeyType="done" onSubmitEditing={() => handleSaveTitle(subTask)} onBlur={() => handleSaveTitle(subTask)} accessibilityLabel="Checklist item" style={[styles.title, styles.titleInput, { color: colors.text, borderBottomColor: colors.accent }]} />
            <ProjectIconButton size={44} accessibilityLabel={`Delete ${subTask.title}`} onPress={() => { setEditing(null); onDelete(subTask.id); }}><Trash2 size={18} color={colors.destructiveText} /></ProjectIconButton>
          </>
        ) : (
          <>
            <Pressable accessibilityRole="button" accessibilityLabel={`${subTask.title}${due ? `, ${due.label}` : ''}`} accessibilityHint={canChange ? 'Renames or deletes it' : undefined} disabled={!canChange} onPress={() => setEditing({ id: subTask.id, title: subTask.title })} style={styles.titleBox}>
              <Text style={[styles.title, { color: subTask.completed ? colors.mutedText : colors.text, textDecorationLine: subTask.completed ? 'line-through' : 'none' }]}>{subTask.title}</Text>
              {due ? <Text style={{ color: due.tone === 'danger' ? colors.destructiveText : due.tone === 'warning' ? colors.warningText : colors.mutedText, fontSize: 13 }}>{due.label}</Text> : null}
            </Pressable>
            {canChange ? <ProjectIconButton size={44} accessibilityLabel={due ? `Change the date of ${subTask.title}` : `Set a date for ${subTask.title}`} onPress={() => onPickDate(subTask)}><CalendarDays size={18} color={due ? colors.icon : colors.mutedText} /></ProjectIconButton> : null}
            {canChange || subTask.assignee ? (
              <ProjectIconButton size={44} isDisabled={!canChange} accessibilityLabel={subTask.assignee ? `${subTask.title} is with ${person?.name ?? 'a former member'}` : `Give ${subTask.title} to someone`} onPress={() => onPickPerson(subTask)}>
                {subTask.assignee ? <UserAvatar userId={subTask.assignee} profileImage={person?.avatar} firstName={person?.name} size={24} /> : <UserPlus size={18} color={colors.mutedText} />}
              </ProjectIconButton>
            ) : null}
          </>
        )}
      </View>
    );
  };

  return (
    <TaskSection title="Checklist" detail={task.subTasks.length > 0 ? `${done} of ${task.subTasks.length}` : undefined}>
      {shown.map(renderItem)}
      {shown.length < task.subTasks.length ? <Pressable accessibilityRole="button" onPress={() => setIsShowingAll(true)} style={styles.more}><Text style={{ color: colors.accentText, fontSize: 14, fontWeight: '700' }}>Show all {task.subTasks.length}</Text></Pressable> : null}
      {task.subTasks.length === 0 && !canWrite ? <Text style={{ color: colors.mutedText, fontSize: 14, paddingHorizontal: PROJECT_GUTTER }}>No checklist.</Text> : null}
      {canWrite ? (
        <View style={styles.item}>
          <ProjectIconButton size={44} accessibilityLabel="Add checklist item" isDisabled={!newSubtask.trim()} onPress={() => void handleAddSubtask()}><Plus size={22} color={newSubtask.trim() ? colors.accentText : colors.mutedText} /></ProjectIconButton>
          <TextInput value={newSubtask} onChangeText={setNewSubtask} onSubmitEditing={() => void handleAddSubtask()} submitBehavior="submit" returnKeyType="done" maxLength={500} placeholder="Add an item" placeholderTextColor={colors.mutedText} accessibilityLabel="New checklist item" style={[styles.title, styles.addInput, { color: colors.text }]} />
        </View>
      ) : null}
    </TaskSection>
  );
}

const styles = StyleSheet.create({
  item: { minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingLeft: 6, paddingRight: 8 },
  check: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  titleBox: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center', paddingVertical: 4, paddingLeft: 2 },
  title: { fontSize: 15, lineHeight: 20 },
  titleInput: { flex: 1, minHeight: 44, borderBottomWidth: 1 },
  addInput: { flex: 1, minHeight: 44, paddingLeft: 2 },
  more: { minHeight: 44, justifyContent: 'center', paddingHorizontal: PROJECT_GUTTER },
});
