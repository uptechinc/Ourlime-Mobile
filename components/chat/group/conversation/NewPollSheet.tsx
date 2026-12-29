import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Plus, X } from 'lucide-react-native';
import { readPollDraft, type PollDraft } from '@/components/chat/group/conversation/conversationRules';
import { WorkspaceToggle } from '@/components/communities/workspace/WorkspaceParts';
import { ProjectButton, ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import DateTimeField from '@/components/ui/DateTimeField';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { GROUP_CHAT_LIMITS } from '@/lib/types/groupChat';

type NewPollSheetProps = { onSend: (poll: PollDraft) => void; onClose: () => void };
type OptionField = { id: number; text: string };

const QUESTION_LENGTH = 300;
const OPTION_LENGTH = 100;

/** Writing a poll. Mount it only while open. */
export default function NewPollSheet({ onSend, onClose }: NewPollSheetProps) {
  const { colors } = useAppTheme();
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState<OptionField[]>([{ id: 1, text: '' }, { id: 2, text: '' }]);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [hidesVoters, setHidesVoters] = useState(false);
  const [allowsNewOptions, setAllowsNewOptions] = useState(false);
  const [closesAt, setClosesAt] = useState<Date | null>(null);
  const [problem, setProblem] = useState('');
  const field = [styles.field, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }];

  const handleSend = (): void => {
    const result = readPollDraft(question, options.map((option) => option.text), { allowMultiple, hidesVoters, allowsNewOptions, closesAt: closesAt?.getTime() });
    if ('problem' in result) { setProblem(result.problem); return; }
    onClose();
    onSend(result.poll);
  };
  const handleChangeOption = (id: number, text: string): void => {
    setProblem('');
    setOptions((current) => current.map((option) => (option.id === id ? { id, text } : option)));
  };

  return (
    <PickerSheet visible title="New poll" onClose={onClose} actionLabel="Send" onAction={handleSend}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form} style={styles.scroll}>
        <TextInput value={question} onChangeText={(text) => { setProblem(''); setQuestion(text); }} autoFocus multiline maxLength={QUESTION_LENGTH} placeholder="Question" placeholderTextColor={colors.mutedText} accessibilityLabel="Question" style={field} />
        {options.map((option, index) => (
          <View key={option.id} style={styles.option}>
            <TextInput value={option.text} onChangeText={(text) => handleChangeOption(option.id, text)} maxLength={OPTION_LENGTH} placeholder={`Option ${index + 1}`} placeholderTextColor={colors.mutedText} accessibilityLabel={`Option ${index + 1}`} style={[field, styles.optionField]} />
            {options.length > 2 ? (
              <ProjectIconButton size={44} accessibilityLabel={`Remove option ${index + 1}`} onPress={() => setOptions((current) => current.filter((entry) => entry.id !== option.id))}><X size={20} color={colors.icon} /></ProjectIconButton>
            ) : null}
          </View>
        ))}
        {options.length < GROUP_CHAT_LIMITS.pollOptions ? (
          <ProjectButton isCompact variant="secondary" label="Add option" icon={<Plus size={18} color={colors.text} />} onPress={() => setOptions((current) => [...current, { id: Math.max(...current.map((entry) => entry.id)) + 1, text: '' }])} />
        ) : null}
        <WorkspaceToggle label="People can choose more than one" value={allowMultiple} onValueChange={setAllowMultiple} />
        <WorkspaceToggle label="People can add options" value={allowsNewOptions} onValueChange={setAllowsNewOptions} />
        <WorkspaceToggle label="Hide who voted" description="Only the number of votes shows" value={hidesVoters} onValueChange={setHidesVoters} />
        <DateTimeField label="Closes (optional)" mode="datetime" placeholder="Stays open" value={closesAt} minimumDate={new Date()} onChange={(date) => { setProblem(''); setClosesAt(date); }} onClear={() => setClosesAt(null)} labelStyle={styles.label} />
        {problem ? <Text accessibilityLiveRegion="assertive" style={{ color: colors.destructiveText, fontSize: 14 }}>{problem}</Text> : null}
      </ScrollView>
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, flexShrink: 1 },
  form: { gap: 12, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
  field: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  optionField: { flex: 1 },
  label: { fontSize: 13 },
});
