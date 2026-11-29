import { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { EHubNotice } from '@/components/ehub/EHubParts';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useEHubCoarseAvailability } from '@/lib/hooks/ehub/useEHubCoarseAvailability';
import { useEHubFeatures } from '@/lib/hooks/ehub/useEHubFeatures';
import { EHUB_COARSE_STATUS_LABELS, formatCoarseDay } from '@/lib/utils/eHubAppointmentDisplay';
import type { EHubCoarseDayStatus } from '@/lib/types/ehubQuotes';

/**
 * The next 14 days as open / limited / full / closed, for a provider who shares advertised hours
 * (EHUB_COARSE_AVAILABILITY). Hidden while the flag is off or the provider has not shared hours. Same as the website.
 */
export default function EHubCoarseAvailability({ providerId }: { providerId: string }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { features } = useEHubFeatures();
  const availability = useEHubCoarseAvailability(providerId, features.coarseAvailability);
  if (!features.coarseAvailability || availability.status === 'idle') return null;
  if (availability.status === 'ready' && !availability.data) return null;
  const tone = (status: EHubCoarseDayStatus) => status === 'open' ? styles.open : status === 'limited' ? styles.limited : status === 'full' ? styles.full : styles.closed;
  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.heading}>Availability over the next 14 days</Text>
    <Text style={styles.body}>Based on the provider’s advertised hours and existing bookings, in Trinidad and Tobago time. This is a guide, not a booking guarantee: agree a time through a quote.</Text>
    {availability.status === 'loading' ? <ActivityIndicator accessibilityLabel="Loading availability" /> : null}
    {availability.status === 'error' ? <EHubNotice tone="error" text="Availability could not load." actionLabel="Try again" onAction={availability.retry} /> : null}
    {availability.data ? <View style={styles.grid}>
      {availability.data.days.map(({ date, status }) => <View key={date} style={[styles.day, tone(status)]} accessible
        accessibilityLabel={`${formatCoarseDay(date)}: ${EHUB_COARSE_STATUS_LABELS[status].label}. ${EHUB_COARSE_STATUS_LABELS[status].description}`}>
        <Text style={styles.dayDate}>{formatCoarseDay(date)}</Text>
        <Text style={styles.dayStatus}>{EHUB_COARSE_STATUS_LABELS[status].label}</Text>
      </View>)}
    </View> : null}
    {availability.data ? <Text style={styles.body}>Open: many advertised times free. Limited: few free. Full: none free. Closed: no advertised hours.</Text> : null}
  </View>;
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    card: { gap: 10, borderRadius: 16, backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, padding: 16 },
    heading: { color: colors.text, fontSize: 18, fontWeight: '900' },
    body: { color: colors.secondaryText, fontSize: 13, lineHeight: 19 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    day: { minWidth: 92, flexGrow: 1, flexBasis: '28%', borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 8 },
    open: { backgroundColor: colors.successSurface },
    limited: { backgroundColor: colors.warningSurface },
    full: { backgroundColor: colors.control },
    closed: { backgroundColor: colors.surface },
    dayDate: { color: colors.text, fontSize: 13, fontWeight: '700' },
    dayStatus: { color: colors.secondaryText, fontSize: 13 },
  });
}
