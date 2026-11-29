import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Award, BadgeCheck, Users } from 'lucide-react-native';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useEHubProviderGrow } from '@/lib/hooks/ehub/useEHubGrow';
import { EHubNotice } from '@/components/ehub/EHubParts';

function formatDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) || date.getTime() === 0 ? '' : date.toDateString();
}

/**
 * The website's EHubShowcaseList: "Featured in" public Communities (each approved by that Community's owner or an
 * admin, and labelled so) and linked Ourlime certificates with their public check. Nothing renders while the feature
 * is off or there is nothing to show.
 */
export default function EHubShowcaseList({ providerId }: { providerId: string }) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { enabled, isLoading, data, error, reload } = useEHubProviderGrow(providerId);
  if (!enabled) return null;
  if (isLoading && !data) return <View style={styles.loading} accessibilityLabel="Loading showcases"><ActivityIndicator color={colors.accent} /></View>;
  if (error) return <EHubNotice tone="error" text={error} actionLabel="Try again" onAction={reload} />;
  if (!data || (data.showcases.length === 0 && data.credentials.length === 0)) return null;

  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.title}>Featured and credentials</Text>
    {data.showcases.map((showcase) => <Pressable key={showcase.communityId} accessibilityRole="link"
      accessibilityLabel={`Featured in ${showcase.communityName}. Community-approved showcase, not an endorsement by Ourlime and not a paid placement.`}
      onPress={() => router.push(`/communities/${encodeURIComponent(showcase.communityId)}` as Href)} style={styles.row}>
      <Users size={20} color={colors.accentText} />
      <View style={styles.flex}>
        <Text style={styles.name}>Featured in {showcase.communityName}</Text>
        <View style={styles.badgeRow}><BadgeCheck size={12} color={colors.mutedText} /><Text style={styles.small}>Community-approved</Text></View>
        <Text style={styles.small}>Showcase{showcase.approvedAt ? ` · since ${formatDate(showcase.approvedAt)}` : ''}. Not an endorsement by Ourlime and not a paid placement.</Text>
      </View>
    </Pressable>)}
    {data.credentials.map((credential) => <Pressable key={credential.code} accessibilityRole="link"
      accessibilityLabel={`${credential.courseTitle}, ${credential.label} from ${credential.issuerName}. Opens the certificate check.`}
      onPress={() => router.push(`/eLearning/certificates/${encodeURIComponent(credential.code)}` as Href)} style={styles.row}>
      <Award size={20} color={colors.accentText} />
      <View style={styles.flex}>
        <Text style={styles.name}>{credential.courseTitle}</Text>
        <Text style={styles.small}>{credential.label} · {credential.issuerName}{credential.accredited ? '' : ' · not an accredited qualification'}{credential.completedAt ? ` · completed ${formatDate(credential.completedAt)}` : ''}</Text>
      </View>
    </Pressable>)}
  </View>;
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { padding: 16, gap: 10, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 18, fontWeight: '900' },
  row: { minHeight: 48, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  flex: { flex: 1, minWidth: 0 },
  name: { color: colors.text, fontSize: 15, fontWeight: '800' },
  small: { color: colors.mutedText, fontSize: 12, lineHeight: 17 },
  loading: { paddingVertical: 16, alignItems: 'center' },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
