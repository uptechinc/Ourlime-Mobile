import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { ExternalLink } from 'lucide-react-native';
import { ProjectButton, ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import StatusMark from '@/components/projectManagement/work/pickers/StatusMark';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { statusOfTask } from '@/lib/types/projectWork';
import type { Task, WorkflowStatus } from '@/lib/types/project';

type DependenciesSheetProps = {
  visible: boolean;
  /** The project's tasks; the task itself and archived ones are left out. */
  tasks: readonly Task[];
  taskId?: string;
  workflow: readonly WorkflowStatus[];
  selectedIds: readonly string[];
  canEdit: boolean;
  note?: string;
  onChange: (ids: string[]) => void;
  onOpenTask?: (task: Task) => void;
  onClose: () => void;
};

/** Mounted only while open. Taps add and remove; closing saves. */
export default function DependenciesSheet(props: DependenciesSheetProps) {
  return props.visible ? <DependenciesContent {...props} /> : null;
}

function DependenciesContent({ tasks, taskId = '', workflow, selectedIds, canEdit, note, onChange, onOpenTask, onClose }: DependenciesSheetProps) {
  const { colors } = useAppTheme();
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string[]>([...selectedIds]);
  const available = useMemo(() => tasks.filter((task) => task.id !== taskId && !task.archived), [taskId, tasks]);
  const missing = useMemo(() => { const known = new Set(available.map((task) => task.id)); return chosen.filter((id) => !known.has(id)); }, [available, chosen]);
  const rows = useMemo(() => {
    const text = query.trim().toLowerCase();
    // The tasks it waited on when the sheet opened stay on top.
    const rank = (task: Task): number => (selectedIds.includes(task.id) ? 0 : projectInsightRules.isOpen(task) ? 1 : 2);
    // A finished task holds nothing back, so it shows only when it is searched for.
    return available.filter((task) => (rank(task) === 0 || (canEdit && (text !== '' || rank(task) === 1))) && task.title.toLowerCase().includes(text))
      .sort((first, second) => rank(first) - rank(second));
  }, [available, canEdit, query, selectedIds]);

  const handleClose = (): void => {
    onClose();
    if (canEdit && (chosen.length !== selectedIds.length || chosen.some((id) => !selectedIds.includes(id)))) onChange(chosen);
  };
  const handleToggle = (id: string): void => setChosen((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));

  return (
    <PickerSheet visible title="Waits on" onClose={handleClose} actionLabel="Done" isTall>
      {note ? <Text style={[styles.note, { color: colors.mutedText }]}>{note}</Text> : null}
      {canEdit ? <TextInput value={query} onChangeText={setQuery} maxLength={100} placeholder="Find a task" placeholderTextColor={colors.mutedText} accessibilityLabel="Find a task" style={[styles.search, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]} /> : null}
      {missing.length > 0 ? (
        <View style={styles.missing}>
          <Text style={{ flex: 1, color: colors.mutedText, fontSize: 14 }}>{missing.length === 1 ? 'One task it waits on is gone.' : `${missing.length} tasks it waits on are gone.`}</Text>
          {canEdit ? <ProjectButton label="Remove" variant="secondary" isCompact onPress={() => setChosen((current) => current.filter((id) => !missing.includes(id)))} /> : null}
        </View>
      ) : null}
      <View style={{ flex: 1 }}>
        <FlashList
          data={rows}
          extraData={chosen}
          keyExtractor={(task) => task.id}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const status = statusOfTask(workflow, item);
            const isChosen = chosen.includes(item.id);
            return (
              <View style={styles.row}>
                <View style={{ flex: 1 }}><PickerRow role="checkbox" label={item.title} accessibilityLabel={`${item.title}, ${status.name}`} leading={<StatusMark status={status} />} isSelected={isChosen} isDisabled={!canEdit} onPress={() => handleToggle(item.id)} /></View>
                {isChosen && onOpenTask ? <ProjectIconButton size={44} accessibilityLabel={`Open ${item.title}`} onPress={() => { handleClose(); onOpenTask(item); }}><ExternalLink size={18} color={colors.icon} /></ProjectIconButton> : null}
              </View>
            );
          }}
          ListEmptyComponent={<Text style={[styles.note, { color: colors.mutedText }]}>{query.trim() ? 'No task has that title.' : 'There are no other open tasks.'}</Text>}
        />
      </View>
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  note: { paddingHorizontal: 16, paddingVertical: 8, fontSize: 14, lineHeight: 20 },
  search: { minHeight: 48, marginHorizontal: 16, marginVertical: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 },
  missing: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
});
