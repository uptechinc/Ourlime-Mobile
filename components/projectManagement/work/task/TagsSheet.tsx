import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { X } from 'lucide-react-native';
import { PROJECT_RIPPLE, ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type TagsSheetProps = { visible: boolean; tags: readonly string[]; onChange: (tags: string[]) => void; onClose: () => void };
const TAG_LIMIT = 50;

/** Mounted only while open. Closing saves, including a tag that is still being typed. */
export default function TagsSheet(props: TagsSheetProps) {
  return props.visible ? <TagsContent {...props} /> : null;
}

function TagsContent({ tags, onChange, onClose }: TagsSheetProps) {
  const { colors } = useAppTheme();
  const [chosen, setChosen] = useState<string[]>([...tags]);
  const [text, setText] = useState('');
  const withTyped = (): string[] => { const tag = text.trim(); return tag && !chosen.includes(tag) && chosen.length < TAG_LIMIT ? [...chosen, tag] : chosen; };
  const handleAdd = (): void => { setChosen(withTyped()); setText(''); };
  const handleClose = (): void => {
    const next = withTyped();
    onClose();
    if (next.length !== tags.length || next.some((tag) => !tags.includes(tag))) onChange(next);
  };
  return (
    <PickerSheet visible title="Tags" onClose={handleClose} actionLabel="Done">
      <ScrollView keyboardShouldPersistTaps="handled">
        {chosen.length > 0 ? (
          <View style={styles.tags}>
            {chosen.map((tag) => (
              <Pressable key={tag} accessibilityRole="button" accessibilityLabel={`Remove tag ${tag}`} onPress={() => setChosen((current) => current.filter((entry) => entry !== tag))} android_ripple={PROJECT_RIPPLE} style={[styles.tag, { backgroundColor: colors.control }]}>
                <Text numberOfLines={1} style={{ flexShrink: 1, color: colors.text, fontSize: 14, fontWeight: '600' }}>{tag}</Text>
                <X size={16} color={colors.mutedText} />
              </Pressable>
            ))}
          </View>
        ) : null}
        <View style={styles.add}>
          <TextInput value={text} onChangeText={setText} onSubmitEditing={handleAdd} submitBehavior="submit" returnKeyType="done" autoFocus={tags.length === 0} maxLength={80} placeholder="Add a tag" placeholderTextColor={colors.mutedText} accessibilityLabel="New tag" style={[styles.input, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]} />
          <ProjectButton label="Add" variant="secondary" isDisabled={!text.trim()} onPress={handleAdd} />
        </View>
      </ScrollView>
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  tag: { minHeight: 44, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 12, overflow: 'hidden' },
  add: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  input: { flex: 1, minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 },
});
