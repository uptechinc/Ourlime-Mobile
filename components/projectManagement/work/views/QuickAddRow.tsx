import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Plus } from 'lucide-react-native';
import { PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectTaskOrderRules } from '@/lib/services/ProjectTaskOrderRules';
import { PASTE_LIMIT, TITLE_LIMIT, pastedTitles } from '@/lib/services/ProjectTaskPasteRules';

type QuickAddRowProps = {
  /** Where the task goes, for screen readers ("In progress"). */
  placeName: string;
  /** Who it will be given to, shown while typing. */
  hint: string;
  /** False when it was not saved: the title goes back in the box. `order` keeps pasted tasks in their order. */
  onAdd: (title: string, order?: number) => Promise<boolean>;
  label?: string;
};
const SAVES_AT_ONCE = 5;

/** "Add task" that turns into a text box. Enter saves and stays, so several can be typed in a row; pasted lines can become one task each. */
export default function QuickAddRow({ placeName, hint, onAdd, label = 'Add task' }: QuickAddRowProps) {
  const { colors } = useAppTheme();
  const [isOpen, setIsOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(0);
  const [pasted, setPasted] = useState<string[]>([]);
  const titleRef = useRef('');
  const change = (value: string): void => { titleRef.current = value; setTitle(value); };
  const handleChange = (value: string): void => {
    const lines = pastedTitles(value);
    setPasted(lines.length > 1 ? lines : []);
    change((lines.length > 1 ? lines.join(' ') : value.replace(/\s*[\r\n]+\s*/g, ' ')).slice(0, TITLE_LIMIT));
  };
  const handleAddAll = async (): Promise<void> => {
    const titles = pasted;
    const orders = projectTaskOrderRules.ordersForNew(titles.length);
    change(''); setPasted([]);
    setSaving((count) => count + titles.length);
    const failed: string[] = [];
    for (let start = 0; start < titles.length; start += SAVES_AT_ONCE) {
      const batch = titles.slice(start, start + SAVES_AT_ONCE);
      const saved = await Promise.all(batch.map((entry, index) => onAdd(entry, orders[start + index])));
      failed.push(...batch.filter((_, index) => !saved[index]));
      setSaving((count) => count - batch.length);
    }
    // What was not saved waits in the box, unless something else is being typed.
    if (failed.length > 0 && !titleRef.current.trim()) { change(failed.join(' ').slice(0, TITLE_LIMIT)); setPasted(failed.length > 1 ? failed : []); }
  };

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
        <TextInput autoFocus value={title} multiline onChangeText={handleChange} onSubmitEditing={() => void (pasted.length > 0 ? handleAddAll() : handleAdd())} onBlur={handleBlur} submitBehavior="submit" returnKeyType="done" maxLength={PASTE_LIMIT * TITLE_LIMIT} placeholder="What needs to be done?" placeholderTextColor={colors.mutedText} accessibilityLabel={`New task in ${placeName}`} style={[styles.input, { color: colors.text }]} />
        {saving > 0 ? <ActivityIndicator size="small" color={colors.accent} /> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={pasted.length > 0 ? `Add ${pasted.length} tasks` : 'Add this task'} accessibilityState={{ disabled: !title.trim() }} disabled={!title.trim()} onPress={() => void (pasted.length > 0 ? handleAddAll() : handleAdd())} android_ripple={PROJECT_RIPPLE} style={styles.add}>
          <Text style={{ color: title.trim() ? colors.accentText : colors.mutedText, fontSize: 15, fontWeight: '700' }}>{pasted.length > 0 ? `Add ${pasted.length}` : 'Add'}</Text>
        </Pressable>
      </View>
      {pasted.length > 0 ? (
        <View style={styles.pasted}>
          <Text accessibilityLiveRegion="polite" style={{ flex: 1, color: colors.secondaryText, fontSize: 13 }}>{pasted.length} lines pasted. Each one becomes a task.</Text>
          <Pressable accessibilityRole="button" onPress={() => setPasted([])} android_ripple={PROJECT_RIPPLE} style={styles.one}><Text style={{ color: colors.accentText, fontSize: 14, fontWeight: '700' }}>Keep as one</Text></Pressable>
        </View>
      ) : null}
      {hint ? <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 12, paddingBottom: 8 }}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  closed: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 12, overflow: 'hidden' },
  open: { paddingLeft: 12, borderRadius: 12, borderWidth: 1 },
  line: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, minWidth: 0, minHeight: 44, maxHeight: 96, paddingVertical: 10, fontSize: 15, textAlignVertical: 'center' },
  pasted: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  one: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center', borderRadius: 12, overflow: 'hidden' },
  add: { minWidth: 56, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, overflow: 'hidden' },
});
