import { Text, View } from 'react-native';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { FieldMessage } from '@/components/eLearning/instructor/InstructorForm';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { useQuizQuestionBank } from '@/lib/hooks/useQuizQuestionBank';
import { QUIZ_QUESTION_BANK_LIMIT, type BankQuestion } from '@/lib/types/quizQuestionBank';

type QuizQuestionBankPanelProps = {
  state: ReturnType<typeof useQuizQuestionBank>;
  canAdd: boolean;
  onAdd: (question: BankQuestion) => void;
};

export function QuizQuestionBankPanel({ state, canAdd, onAdd }: QuizQuestionBankPanelProps) {
  const { colors } = useAppTheme();
  const { open, bank, busy, error, message, removeId, setRemoveId, toggle, reload, remove } = state;
  const body = { color: colors.secondaryText, fontSize: 13 };

  return <View style={{ gap: 8 }}>
    <ELearningButton variant="secondary" label={open ? 'Hide question bank' : 'Open question bank'} onPress={toggle} />
    {open ? <View style={{ gap: 8 }}>
      <Text style={body}>Reuse questions across your courses. A question added to a quiz is an editable copy.</Text>
      {busy ? <Text accessibilityLiveRegion="polite" style={body}>Updating question bank…</Text> : null}
      {error ? <>
        <FieldMessage error={error} />
        <ELearningButton variant="secondary" label="Reload question bank" isDisabled={busy} onPress={reload} />
      </> : null}
      {message ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{message}</Text> : null}
      {bank ? <>
        <Text style={body}>{bank.questions.length} of {QUIZ_QUESTION_BANK_LIMIT} saved</Text>
        {bank.questions.length ? bank.questions.map((question) => <View key={question.id} style={{ gap: 8, padding: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 12 }}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>{question.title}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {removeId === question.id ? <>
              <ELearningButton variant="secondary" label="Remove from bank" isDisabled={busy} onPress={() => remove(question.id)} />
              <ELearningButton variant="secondary" label="Keep question" isDisabled={busy} onPress={() => setRemoveId('')} />
            </> : <>
              <ELearningButton variant="secondary" label="Add to quiz" isDisabled={!canAdd || busy} accessibilityLabel={`Add ${question.title} to quiz`} onPress={() => onAdd(question)} />
              <ELearningButton variant="secondary" label="Remove" isDisabled={busy} accessibilityLabel={`Remove ${question.title} from bank`} onPress={() => setRemoveId(question.id)} />
            </>}
          </View>
        </View>) : <Text style={body}>No saved questions yet.</Text>}
      </> : null}
    </View> : null}
  </View>;
}
