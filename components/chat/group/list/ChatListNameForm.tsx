import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { PROJECT_ACTION_GREEN } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { CHAT_LIST_NAME_LENGTH, chatListNameProblem } from '@/lib/messaging/chatLists';
import type { ChatList } from '@/lib/types/groupChat';

type ChatListNameFormProps = {
  label: string;
  saveLabel: string;
  /** The list that gets another name; left out for a new one. */
  list?: ChatList;
  lists: readonly ChatList[];
  onSave: (name: string) => void;
  onCancel: () => void;
};

/** The name of a chat list, inside a sheet. */
export default function ChatListNameForm({ label, saveLabel, list, lists, onSave, onCancel }: ChatListNameFormProps) {
  const { colors } = useAppTheme();
  const [name, setName] = useState(list?.name ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const save = (): void => {
    const found = chatListNameProblem(name, lists, list?.id);
    if (found) setProblem(found);
    else onSave(name.trim());
  };
  return (
    <View style={styles.form}>
      <TextInput
        value={name} onChangeText={(next) => { setName(next); setProblem(null); }} autoFocus maxLength={CHAT_LIST_NAME_LENGTH} placeholder="Work, family" placeholderTextColor={colors.mutedText}
        accessibilityLabel={label} returnKeyType="done" onSubmitEditing={save} style={[styles.input, { color: colors.text, backgroundColor: colors.input, borderColor: problem ? colors.destructiveText : colors.border }]}
      />
      {problem ? <Text accessibilityRole="alert" style={{ color: colors.destructiveText, fontSize: 14 }}>{problem}</Text> : null}
      <View style={styles.buttons}>
        <Pressable accessibilityRole="button" onPress={onCancel} style={[styles.button, { backgroundColor: colors.control }]}><Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>Cancel</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={save} style={[styles.button, { backgroundColor: PROJECT_ACTION_GREEN }]}><Text style={{ color: '#ffffff', fontSize: 14, fontWeight: '700' }}>{saveLabel}</Text></Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  input: { minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  button: { minHeight: 44, minWidth: 80, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 12 },
});
