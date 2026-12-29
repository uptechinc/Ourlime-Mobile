import { useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Milestone as MilestoneIcon } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectService } from '@/lib/services/ProjectService';
import type { Milestone } from '@/lib/types/project';

type MilestoneSheetProps = {
  visible: boolean;
  projectId: string;
  milestones: readonly Milestone[];
  selectedId: string;
  /** Owners, admins and project managers can add one here (milestone.manage). */
  canAdd: boolean;
  onSelect: (milestoneId: string) => void;
  onClose: () => void;
};

/** The project's milestones, or none. A new one appears in the list as soon as it is saved. */
export default function MilestoneSheet({ visible, projectId, milestones, selectedId, canAdd, onSelect, onClose }: MilestoneSheetProps) {
  const { colors } = useAppTheme();
  const [name, setName] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const handleSelect = (id: string): void => { onClose(); if (id !== selectedId) onSelect(id); };
  const handleAdd = async (): Promise<void> => {
    const trimmed = name.trim();
    if (!trimmed || isAdding) return;
    setIsAdding(true);
    try {
      await projectService.createMilestone(projectId, { name: trimmed });
      setName('');
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'The milestone was not saved. Try again.');
    } finally {
      setIsAdding(false);
    }
  };
  return (
    <PickerSheet visible={visible} title="Milestone" onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled">
        <PickerRow label="No milestone" isSelected={!selectedId} onPress={() => handleSelect('')} />
        {milestones.map((milestone) => <PickerRow key={milestone.id} label={milestone.name} detail={milestone.completed ? 'Completed' : undefined} leading={<MilestoneIcon size={20} color={colors.icon} />} isSelected={milestone.id === selectedId} onPress={() => handleSelect(milestone.id)} />)}
        {canAdd ? (
          <View style={styles.add}>
            <TextInput value={name} onChangeText={setName} onSubmitEditing={() => void handleAdd()} returnKeyType="done" maxLength={200} placeholder="New milestone" placeholderTextColor={colors.mutedText} accessibilityLabel="New milestone" style={[styles.input, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]} />
            <ProjectButton label="Add" variant="secondary" isBusy={isAdding} isDisabled={!name.trim()} onPress={() => void handleAdd()} />
          </View>
        ) : null}
      </ScrollView>
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  add: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  input: { flex: 1, minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 },
});
