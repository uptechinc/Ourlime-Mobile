import { useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import FormSheet from '@/components/chat/group/community/FormSheet';
import { pollOptionProblem } from '@/lib/chat/groupMessageFeatures';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GroupPoll } from '@/lib/types/groupChat';

type PollOptionSheetProps = { poll: GroupPoll; onAdd: (text: string) => Promise<boolean>; onClose: () => void };

const OPTION_LENGTH = 100;

export default function PollOptionSheet({ poll, onAdd, onClose }: PollOptionSheetProps) {
  const { colors } = useAppTheme();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const handleAdd = async (): Promise<void> => {
    const wrong = pollOptionProblem(poll, text);
    setProblem(wrong || null);
    if (wrong) return;
    setIsSaving(true);
    const isAdded = await onAdd(text);
    setIsSaving(false);
    if (isAdded) onClose();
  };
  return (
    <FormSheet title="Add an option" actionLabel="Add" isTall={false} isActionDisabled={!text.trim()} isSaving={isSaving} savingLabel="Adding the option…" errorMessage={problem} onAction={() => void handleAdd()} onClose={onClose}>
      <TextInput value={text} onChangeText={(next) => { setProblem(null); setText(next); }} autoFocus editable={!isSaving} maxLength={OPTION_LENGTH} placeholder="Option" placeholderTextColor={colors.mutedText} accessibilityLabel={`New option for ${poll.question}`} returnKeyType="done" onSubmitEditing={() => void handleAdd()} style={[styles.field, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]} />
    </FormSheet>
  );
}

const styles = StyleSheet.create({ field: { minHeight: 48, marginHorizontal: 16, marginVertical: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 } });
