import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Check, Trash2 } from 'lucide-react-native';
import { PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import StatusMark from '@/components/projectManagement/work/pickers/StatusMark';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectWorkflowEditRules, STATUS_KINDS, STATUS_NAME_LIMIT } from '@/lib/services/ProjectWorkflowEditRules';
import type { WorkflowStatus } from '@/lib/types/project';
import { WORKFLOW_COLORS } from '@/lib/types/projectWork';

type StatusEditSheetProps = {
  status: WorkflowStatus;
  workflow: readonly WorkflowStatus[];
  onSave: (status: WorkflowStatus) => void;
  onRemove: () => void;
  onClose: () => void;
};

const COLOR_NAMES = ['Slate', 'Blue', 'Cyan', 'Green', 'Lime', 'Yellow', 'Orange', 'Red', 'Pink', 'Purple', 'Indigo', 'Stone'];

/** One status: its name, colour and kind. Mount it only while open. */
export default function StatusEditSheet({ status, workflow, onSave, onRemove, onClose }: StatusEditSheetProps) {
  const { colors } = useAppTheme();
  const [draft, setDraft] = useState(status);
  const isNew = !workflow.some((entry) => entry.id === status.id);
  const canChangeKind = isNew || projectWorkflowEditRules.canChangeKind(workflow, status);
  const problem = projectWorkflowEditRules.problem(workflow, draft);
  const heading = [styles.heading, { color: colors.mutedText }];

  return (
    <PickerSheet visible title={isNew ? 'New status' : 'Edit status'} actionLabel="Done" isActionDisabled={problem !== ''} onAction={() => onSave(draft)} onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled">
        <TextInput value={draft.name} onChangeText={(name) => setDraft((current) => ({ ...current, name }))} autoFocus={isNew} maxLength={STATUS_NAME_LIMIT} placeholder="Status name" placeholderTextColor={colors.mutedText} accessibilityLabel="Status name" returnKeyType="done" style={[styles.input, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]} />
        {problem && draft.name.trim() ? <Text accessibilityRole="alert" style={[styles.problem, { color: colors.destructiveText }]}>{problem}</Text> : null}

        <Text accessibilityRole="header" style={heading}>Colour</Text>
        <View accessibilityRole="radiogroup" style={styles.colors}>
          {WORKFLOW_COLORS.map((color, index) => (
            <Pressable key={color} accessibilityRole="radio" accessibilityLabel={COLOR_NAMES[index] ?? color} accessibilityState={{ checked: draft.color === color }} onPress={() => setDraft((current) => ({ ...current, color }))} android_ripple={PROJECT_RIPPLE} style={styles.swatch}>
              <View style={[styles.dot, { backgroundColor: color }]}>{draft.color === color ? <Check size={18} color="#ffffff" /> : null}</View>
            </Pressable>
          ))}
        </View>

        <Text accessibilityRole="header" style={heading}>Kind</Text>
        {canChangeKind
          ? STATUS_KINDS.map((kind) => <PickerRow key={kind.value} label={kind.label} detail={kind.detail} leading={<StatusMark status={{ color: draft.color, category: kind.value }} />} isSelected={draft.category === kind.value} onPress={() => setDraft((current) => ({ ...current, category: kind.value }))} />)
          : <Text style={[styles.fixed, { color: colors.secondaryText }]}>{STATUS_KINDS.find((kind) => kind.value === draft.category)?.label}. This one keeps its kind.</Text>}

        {!isNew && projectWorkflowEditRules.canRemove(workflow, status.id) ? <PickerRow role="button" label="Remove status" leading={<Trash2 size={20} color={colors.destructive} />} onPress={onRemove} /> : null}
      </ScrollView>
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 48, marginHorizontal: 16, marginVertical: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 },
  problem: { paddingHorizontal: 16, fontSize: 13, lineHeight: 18 },
  heading: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4, fontSize: 13, fontWeight: '700' },
  colors: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8 },
  swatch: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  fixed: { paddingHorizontal: 16, paddingVertical: 8, fontSize: 14, lineHeight: 20 },
});
