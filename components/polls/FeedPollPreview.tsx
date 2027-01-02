import { Image, Text, View } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { pollSettingsService } from '@/lib/services/PollSettingsService';
import type { PostVisibility } from '@/lib/services/PostService';
import type { PollSettingsDraft } from '@/lib/types/polls';

type FeedPollPreviewProps = {
  question: string;
  options: string[];
  settings: PollSettingsDraft;
  visibility: PostVisibility;
  imageUri?: string;
};

const audienceText = (visibility: PostVisibility): string =>
  visibility === 'public' ? 'Everyone on Ourlime who can see this post' : visibility === 'private' ? 'Only you' : 'Your friends';

/** What people will see, before a home-feed poll is posted (the website's CreatePollModal preview). */
export default function FeedPollPreview({ question, options, settings, visibility, imageUri }: FeedPollPreviewProps) {
  const { colors } = useAppTheme();
  const schedule = pollSettingsService.schedule(settings);
  const details = [
    { label: 'Who can vote', value: audienceText(visibility) },
    { label: 'Open', value: `${schedule.opensAt ? pollSettingsService.formatMoment(schedule.opensAt) : 'Now'} – ${pollSettingsService.formatMoment(schedule.closesAt)}` },
    { label: 'Results', value: settings.resultsVisibility === 'always' ? 'Shown as votes come in' : pollSettingsService.hiddenMessage(settings.resultsVisibility) },
    { label: 'Answers', value: pollSettingsService.describe(settings) },
  ];

  return (
    <View style={{ gap: 14 }}>
      <Text style={{ color: colors.mutedText }}>This is what participants will see.</Text>
      <View style={{ padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
        <Text style={{ color: colors.mutedText, fontSize: 12, fontWeight: '700' }}>Poll</Text>
        <Text accessibilityRole="header" style={{ marginTop: 4, marginBottom: 12, color: colors.text, fontSize: 18, lineHeight: 24, fontWeight: '700' }}>{question}</Text>
        {imageUri ? <Image source={{ uri: imageUri }} accessibilityLabel="Poll image" resizeMode="contain" style={{ width: '100%', height: 200, marginBottom: 12, borderRadius: 12, backgroundColor: colors.control }} /> : null}
        {options.map((option, index) => (
          <View key={`${index}-${option}`} style={{ marginBottom: 8, paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.elevated }}>
            <Text style={{ color: colors.text, fontWeight: '600' }}>{option}</Text>
          </View>
        ))}
      </View>
      <View style={{ gap: 10, padding: 16, borderRadius: 16, backgroundColor: colors.control }}>
        {details.map((detail) => (
          <View key={detail.label} accessible>
            <Text style={{ color: colors.mutedText, fontSize: 12 }}>{detail.label}</Text>
            <Text style={{ marginTop: 2, color: colors.text, fontWeight: '600' }}>{detail.value}</Text>
          </View>
        ))}
      </View>
      <View style={{ padding: 12, borderRadius: 14, backgroundColor: colors.successSurface }}>
        <Text style={{ color: colors.successText, fontSize: 12, lineHeight: 18 }}>
          {settings.anonymous
            ? 'Privacy: this poll is anonymous. You see totals only and never who voted. Ourlime keeps each answer privately so everyone votes once.'
            : 'Privacy: you can see who chose each answer. Other people see totals only.'}
          {' '}Results are from people who chose to answer and are not a representative sample.
        </Text>
      </View>
    </View>
  );
}
