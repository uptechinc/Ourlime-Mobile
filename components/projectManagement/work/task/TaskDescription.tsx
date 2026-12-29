import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { PROJECT_GUTTER, ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useSaveOnLeave } from '@/lib/hooks/useSaveOnLeave';

type TaskDescriptionProps = { value: string; canWrite: boolean; onSave: (description: string) => Promise<boolean> };

/** The description. A tap edits it in place. */
export default function TaskDescription({ value, canWrite, onSave }: TaskDescriptionProps) {
  const { colors } = useAppTheme();
  const [draft, setDraft] = useState<string | null>(null);
  const handleSave = async (): Promise<void> => {
    const text = draft?.trim() ?? '';
    setDraft(null);
    // What was typed comes back if it was not saved.
    if (text !== value && !await onSave(text)) setDraft(text);
  };
  useSaveOnLeave(() => { if (draft !== null) void handleSave(); });
  if (draft !== null) {
    return (
      <View style={styles.box}>
        <TextInput value={draft} onChangeText={setDraft} multiline autoFocus maxLength={100000} placeholder="Add a description" placeholderTextColor={colors.mutedText} accessibilityLabel="Description" style={[styles.input, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]} />
        <View style={styles.actions}>
          <ProjectButton label="Cancel" variant="secondary" isCompact onPress={() => setDraft(null)} />
          <ProjectButton label="Save" isCompact onPress={() => void handleSave()} />
        </View>
      </View>
    );
  }
  if (!value && !canWrite) return null;
  return (
    <Pressable accessibilityRole={canWrite ? 'button' : 'text'} accessibilityLabel={value || 'Add a description'} accessibilityHint={canWrite && value ? 'Changes the description' : undefined} disabled={!canWrite} onPress={() => setDraft(value)} style={styles.text}>
      <Text style={{ color: value ? colors.text : colors.mutedText, fontSize: 15, lineHeight: 22 }}>{value || 'Add a description'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8, paddingHorizontal: PROJECT_GUTTER, paddingVertical: 8 },
  input: { minHeight: 120, maxHeight: 320, padding: 12, borderRadius: 12, borderWidth: 1, fontSize: 16, lineHeight: 22, textAlignVertical: 'top' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  text: { minHeight: 44, justifyContent: 'center', paddingHorizontal: PROJECT_GUTTER, paddingVertical: 8 },
});
