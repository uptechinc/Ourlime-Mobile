import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { History, PauseCircle, Users } from 'lucide-react-native';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useEHubFeatures } from '@/lib/hooks/ehub/useEHubFeatures';
import { eHubRatingService } from '@/lib/services/EHubRatingService';
import { RATING_DISPLAY_POLICY_OFF, RATING_MINIMUM_PUBLIC_COUNT_DEFAULT, type RatingDisplay, type RatingDisplayPolicy } from '@/lib/types/ratings';

let cached: Promise<RatingDisplayPolicy | null> | null = null;

/** getEHubRatingDisplayPolicy once per app session; null when it cannot be read (an older server, or offline). */
function loadRatingDisplayPolicy(): Promise<RatingDisplayPolicy | null> {
  cached ??= eHubRatingService.getDisplayPolicy()
    .then((policy) => ({ enabled: policy.enabled === true, minimumPublicCount: Number.isInteger(policy.minimumPublicCount) && policy.minimumPublicCount >= 1 ? policy.minimumPublicCount : RATING_MINIMUM_PUBLIC_COUNT_DEFAULT }))
    .catch((error: unknown) => {
      console.warn('[loadRatingDisplayPolicy] Error:', error instanceof Error ? error.message : 'Unable to load the rating display policy');
      cached = null;
      return null;
    });
  return cached;
}

/**
 * The policy to pass to ratingDisplayFor for averages that do not come from the rating callables (provider headers,
 * directory cards, the product header). Off until the ratingCategoryControls feature is on; then the server's minimum,
 * or the default minimum when it cannot be asked (hide rather than show a thin average).
 */
export function useRatingDisplayPolicy(): RatingDisplayPolicy {
  const { features } = useEHubFeatures();
  const enabled = features.ratingCategoryControls;
  const [policy, setPolicy] = useState<RatingDisplayPolicy | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void loadRatingDisplayPolicy().then((value) => { if (active) setPolicy(value); });
    return () => { active = false; };
  }, [enabled]);
  if (!enabled) return RATING_DISPLAY_POLICY_OFF;
  return policy ?? { enabled: true, minimumPublicCount: RATING_MINIMUM_PUBLIC_COUNT_DEFAULT };
}

/** Shown instead of an average while the policy withholds it: "Not enough ratings yet (N)", or ratings paused for the category. */
export function EHubRatingWithheld({ display, unit = 'rating', minimum }: { display: RatingDisplay; unit?: 'rating' | 'review'; minimum?: number }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  if (display.state !== 'paused' && display.state !== 'insufficient') return null;
  const paused = display.state === 'paused';
  const plural = `${unit}s`;
  const detail = paused
    ? `New ${plural} are not being accepted and no average is shown.${display.count ? ` ${display.count} earlier ${display.count === 1 ? unit : plural} stay${display.count === 1 ? 's' : ''} visible below.` : ''}`
    : `An average appears once ${minimum ? `${minimum} members have` : 'enough members have'} ${unit === 'review' ? 'reviewed' : 'rated'}. Each ${unit} is shown below.`;
  return <View accessible accessibilityRole="text" accessibilityLabel={`${display.accessibilityLabel} ${detail}`} style={styles.box}>
    {paused ? <PauseCircle size={18} color={colors.mutedText} /> : <Users size={18} color={colors.mutedText} />}
    <View style={styles.copy}>
      <Text style={styles.title}>{paused ? 'Ratings are paused for this category' : display.label}</Text>
      <Text style={styles.detail}>{detail}</Text>
    </View>
  </View>;
}

/** "Earlier rating" on a review left before its category's ratings were paused. */
export function EHubEarlierRatingBadge({ unit = 'rating' }: { unit?: 'rating' | 'review' }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  return <View accessible accessibilityLabel={`Earlier ${unit}, left before ${unit}s for this category were paused and not counted in an average`} style={styles.badge}>
    <History size={12} color={colors.secondaryText} />
    <Text style={styles.badgeText}>Earlier {unit}</Text>
  </View>;
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12, borderRadius: 12, backgroundColor: colors.control, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  copy: { flex: 1, gap: 3 },
  title: { color: colors.text, fontSize: 14, fontWeight: '800' },
  detail: { color: colors.secondaryText, fontSize: 13, lineHeight: 18 },
  badge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.control },
  badgeText: { color: colors.secondaryText, fontSize: 11, fontWeight: '700' },
});
