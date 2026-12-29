import { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { GROUP_CHAT_LIMITS } from '@/lib/types/groupChat';
import FormSheet from '../community/FormSheet';
import SheetNote from './SheetNote';

type MyTagSheetProps = {
  tag: string;
  /** '' removes it. Answers whether it was saved. */
  onSave: (tag: string) => Promise<boolean>;
  onClose: () => void;
};

/** What this person does in the group, a few words under their name. */
export default function MyTagSheet({ tag, onSave, onClose }: MyTagSheetProps) {
  const { colors } = useAppTheme();
  const [text, setText] = useState(tag);
  const [isSaving, setIsSaving] = useState(false);
  const save = async (next: string): Promise<void> => {
    if (next === tag) { onClose(); return; }
    setIsSaving(true);
    const isSaved = await onSave(next);
    setIsSaving(false);
    if (isSaved) onClose();
  };
  return (
    <FormSheet isTall={false} title="Your tag" actionLabel="Save" isActionDisabled={false} isSaving={isSaving} savingLabel="Saving your tag…" errorMessage={null} onAction={() => void save(text.trim())} onClose={onClose}>
      <SheetNote text="Everyone in this group sees it with your name." />
      <TextInput
        value={text} onChangeText={setText} autoFocus editable={!isSaving} maxLength={GROUP_CHAT_LIMITS.tagLength} placeholder="Coach, treasurer, driver" placeholderTextColor={colors.mutedText} accessibilityLabel="Your tag"
        returnKeyType="done" onSubmitEditing={() => void save(text.trim())} style={[styles.field, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]}
      />
      {tag ? <PickerRow role="button" label="Remove tag" leading={<Trash2 size={20} color={colors.destructiveText} />} isDisabled={isSaving} onPress={() => void save('')} /> : null}
    </FormSheet>
  );
}

const styles = StyleSheet.create({ field: { minHeight: 48, marginHorizontal: 16, marginVertical: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 } });
