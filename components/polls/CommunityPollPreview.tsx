import { Text, View } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { pollSettingsService } from '@/lib/services/PollSettingsService';
import type { PollDraftQuestion, PollSettingsDraft } from '@/lib/types/polls';

type CommunityPollPreviewProps = {
  question: string;
  pollType: 'single' | 'consultation';
  /** Without the empty ones. */
  options: string[];
  questions: PollDraftQuestion[];
  settings: PollSettingsDraft;
  audienceText: string;
};

/** What voters will see, and the rules the poll will run by (the website's preview). */
export default function CommunityPollPreview({ question, pollType, options, questions, settings, audienceText }: CommunityPollPreviewProps) {
  const { colors } = useAppTheme();
  const isSingle = pollType === 'single';
  const schedule = pollSettingsService.schedule(settings);
  const facts = [
    { label: 'Who can vote', value: audienceText },
    { label: 'Open', value: `${schedule.opensAt ? pollSettingsService.formatMoment(schedule.opensAt) : 'Now'} – ${pollSettingsService.formatMoment(schedule.closesAt)}` },
    { label: 'Results', value: settings.resultsVisibility === 'always' ? 'Shown as votes come in' : pollSettingsService.hiddenMessage(settings.resultsVisibility) },
    { label: 'Answers', value: isSingle ? pollSettingsService.describe(settings) : settings.anonymous ? 'Anonymous' : 'You can see who chose each answer' },
  ];
  const optionList = (labels: string[]) => labels.map((label, index) => (
    <View key={`${index}-${label}`} style={{ paddingHorizontal: 12, paddingVertical: 10, borderRadius: 11, borderWidth: 1, borderColor: colors.border }}>
      <Text style={{ color: colors.text }}>{label}</Text>
    </View>
  ));

  return (
    <View style={{ gap: 14 }}>
      <Text style={{ color: colors.mutedText }}>This is what people will see.</Text>
      <View style={{ gap: 9, padding: 15, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
        <Text style={{ color: colors.mutedText, fontSize: 12, fontWeight: '800' }}>{isSingle ? 'Poll' : 'Consultation'}</Text>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 18, fontWeight: '900' }}>{question.trim()}</Text>
        {isSingle ? optionList(options) : questions.map((entry, index) => (
          <View key={index} style={{ gap: 7, marginTop: 6 }}>
            <Text style={{ color: colors.text, fontWeight: '800' }}>{index + 1}. {entry.text.trim()}{entry.allowMultiple ? <Text style={{ color: colors.mutedText, fontSize: 12, fontWeight: '400' }}> (choose any)</Text> : null}</Text>
            {optionList(entry.options)}
          </View>
        ))}
      </View>
      <View style={{ gap: 11, padding: 15, borderRadius: 16, backgroundColor: colors.control }}>
        {facts.map((fact) => (
          <View key={fact.label}>
            <Text style={{ color: colors.mutedText, fontSize: 12 }}>{fact.label}</Text>
            <Text style={{ marginTop: 2, color: colors.text, fontWeight: '700' }}>{fact.value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
