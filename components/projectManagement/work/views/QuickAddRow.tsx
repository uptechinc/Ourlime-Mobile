import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Plus } from 'lucide-react-native';
import { PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type QuickAddRowProps = {
  /** Where the task goes, for screen readers ("In progress"). */
  placeName: string;
  /** Who it will be given to, shown while typing. */
  hint: string;
  /** False when it was not saved: the title goes back in the box. */
  onAdd: (title: string) => Promise<boolean>;
  label?: string;
};
const TITLE_LIMIT = 200;

/** "Add task" that turns into a text box. Enter saves and stays, so several can be typed in a row. */
export default function QuickAddRow({ placeName, hint, onAdd, label = 'Add task' }: QuickAddRowProps) {
  const { colors } = useAppTheme();
  const [isOpen, setIsOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(0);
  const titleRef = useRef('');
  const change = (value: string): void => { titleRef.current = value; setTitle(value); };

  const handleAdd = async (): Promise<void> => {
    const typed = titleRef.current.trim();
    if (!typed) return;
    change('');
    setSaving((count) => count + 1);
    const isSaved = await onAdd(typed);
    setSaving((count) => count - 1);
    // Whatever was typed meanwhile is not lost either.
    if (!isSaved) change([typed, titleRef.current].filter(Boolean).join(' '));
  };
  const handleBlur = (): void => { if (!titleRef.current.trim()) setIsOpen(false); };

  if (!isOpen) return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label} in ${placeName}`} onPress={() => setIsOpen(true)} android_ripple={PROJECT_RIPPLE} style={styles.closed}>
      <Plus size={18} color={colors.mutedText} />
      <Text style={{ color: colors.mutedText, fontSize: 15, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={[styles.open, { backgroundColor: colors.surface, borderColor: colors.accent }]}>
      <View style={styles.line}>
        <TextInput autoFocus value={title} onChangeText={change} onSubmitEditing={() => void handleAdd()} onBlur={handleBlur} submitBehavior="submit" returnKeyType="done" maxLength={TITLE_LIMIT} placeholder="What needs to be done?" placeholderTextColor={colors.mutedText} accessibilityLabel={`New task in ${placeName}`} style={[styles.input, { color: colors.text }]} />
        {saving > 0 ? <ActivityIndicator size="small" color={colors.accent} /> : null}
        <Pressable accessibilityRole="button" accessibilityLabel="Add this task" accessibilityState={{ disabled: !title.trim() }} disabled={!title.trim()} onPress={() => void handleAdd()} android_ripple={PROJECT_RIPPLE} style={styles.add}>
          <Text style={{ color: title.trim() ? colors.accentText : colors.mutedText, fontSize: 15, fontWeight: '700' }}>Add</Text>
        </Pressable>
      </View>
      {hint ? <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 12, paddingBottom: 8 }}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  closed: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 12, overflow: 'hidden' },
  open: { paddingLeft: 12, borderRadius: 12, borderWidth: 1 },
  line: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, minWidth: 0, minHeight: 44, paddingVertical: 0, fontSize: 15 },
  add: { minWidth: 56, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, overflow: 'hidden' },
});
