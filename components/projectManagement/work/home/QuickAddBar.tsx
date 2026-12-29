import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { ArrowUp, CalendarDays, FolderKanban, UserRound } from 'lucide-react-native';
import { projectColorHex } from '@/components/projectManagement/projectColors';
import { PROJECT_ACTION_GREEN } from '@/components/projectManagement/ProjectUiParts';
import DateSheet from '@/components/projectManagement/work/pickers/DateSheet';
import PeopleSheet from '@/components/projectManagement/work/pickers/PeopleSheet';
import { peopleLabel, peopleOfWork } from '@/components/projectManagement/work/pickers/pickerPeople';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import ValueChip from '@/components/projectManagement/work/task/ValueChip';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { MyWorkDraft } from '@/lib/hooks/useMyWork';
import { useProjectInvite } from '@/lib/hooks/useProjectInvite';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectPermissions } from '@/lib/services/ProjectPermissionMatrix';
import { projectService } from '@/lib/services/ProjectService';
import type { ProjectRole } from '@/lib/types/project';
import type { WorkProject } from '@/lib/types/projectWork';

type QuickAddBarProps = {
  /** Projects this person may add tasks to. */
  projects: WorkProject[];
  roleOf: (projectId: string) => ProjectRole | undefined;
  currentUserId: string;
  bottomInset: number;
  onAdd: (draft: MyWorkDraft) => Promise<boolean>;
};

/** "Add a task" at the bottom of My work. The project, date and people show once it is used; the project is remembered while the screen is open. */
export default function QuickAddBar({ projects, roleOf, currentUserId, bottomInset, onAdd }: QuickAddBarProps) {
  const { colors } = useAppTheme();
  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [assignees, setAssignees] = useState<string[]>([currentUserId]);
  const [picker, setPicker] = useState<'project' | 'date' | 'people' | null>(null);
  const [isFocused, setIsFocused] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const taskIdRef = useRef('');
  const project = projects.find((entry) => entry.projectId === projectId) ?? projects[0];
  const invite = useProjectInvite(project.projectId);
  const role = roleOf(project.projectId);
  const people = peopleOfWork(project.members);
  const nameOf = (id: string): string => people.find((person) => person.id === id)?.name ?? 'Member';
  const today = projectInsightRules.today();
  const isOpen = isFocused || Boolean(title.trim()) || Boolean(dueDate) || picker !== null;
  const canSend = Boolean(title.trim()) && !isAdding;

  // People belong to one project: another project starts with this person again.
  useEffect(() => { setAssignees([currentUserId]); }, [currentUserId, project.projectId]);

  const handleAdd = async (): Promise<void> => {
    const text = title.trim();
    if (!text || isAdding) return;
    setIsAdding(true);
    try {
      taskIdRef.current = taskIdRef.current || await projectService.newTaskId();
      if (!await onAdd({ taskId: taskIdRef.current, project, title: text, dueDate, assignees })) return;
      taskIdRef.current = '';
      setTitle('');
      setDueDate('');
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <View style={[styles.bar, { backgroundColor: colors.surface, borderColor: colors.border, paddingBottom: 8 + bottomInset }]}>
      {isOpen ? (
        <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <ValueChip name="Project" icon={<View style={[styles.dot, { backgroundColor: projectColorHex(project.color) }]} />} label={project.name} onPress={() => setPicker('project')} />
          <ValueChip name="Due date" icon={<CalendarDays size={18} color={colors.icon} />} label={projectInsightRules.dueLabel(dueDate, today)?.label ?? 'Due date'} isEmpty={!dueDate} onPress={() => setPicker('date')} />
          <ValueChip name="Assigned to" icon={<UserRound size={18} color={colors.icon} />} label={peopleLabel(assignees, nameOf, currentUserId)} onPress={() => setPicker('people')} />
        </ScrollView>
      ) : null}
      <View style={styles.entry}>
        <TextInput
          value={title}
          onChangeText={setTitle}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onSubmitEditing={() => void handleAdd()}
          submitBehavior="submit"
          returnKeyType="done"
          maxLength={200}
          editable={!isAdding}
          placeholder="Add a task"
          placeholderTextColor={colors.mutedText}
          accessibilityLabel="New task title"
          style={[styles.input, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]}
        />
        <Pressable accessibilityRole="button" accessibilityLabel="Add task" accessibilityState={{ disabled: !canSend, busy: isAdding }} disabled={!canSend} onPress={() => void handleAdd()} android_ripple={{ color: 'rgba(255,255,255,0.2)' }} style={[styles.send, { opacity: canSend || isAdding ? 1 : 0.4 }]}>
          {isAdding ? <ActivityIndicator size="small" color="#ffffff" /> : <ArrowUp size={22} color="#ffffff" />}
        </Pressable>
      </View>

      <PickerSheet visible={picker === 'project'} title="Project" onClose={() => setPicker(null)}>
        <ScrollView>
          {projects.map((entry) => <PickerRow key={entry.projectId} label={entry.name} leading={<FolderKanban size={20} color={projectColorHex(entry.color)} />} isSelected={entry.projectId === project.projectId} onPress={() => { setProjectId(entry.projectId); setPicker(null); }} />)}
        </ScrollView>
      </PickerSheet>
      <DateSheet visible={picker === 'date'} value={dueDate} minimum={today} onSelect={setDueDate} onClose={() => setPicker(null)} />
      <PeopleSheet
        visible={picker === 'people'}
        people={people}
        currentUserId={currentUserId}
        selectedIds={assignees}
        onlyMe={role !== undefined && !projectPermissions.can(role, 'task.assign_any')}
        onChange={(ids) => setAssignees(ids.length ? ids : [currentUserId])}
        onInvite={projectPermissions.can(role, 'project.manage_members') ? invite : undefined}
        onClose={() => setPicker(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, gap: 8 },
  chips: { gap: 8, paddingHorizontal: 16 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  entry: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  input: { flex: 1, minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 },
  send: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: PROJECT_ACTION_GREEN },
});
