import { Text, View } from 'react-native';
import { SellerButton } from '@/components/ehub/EHubSellerFormParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useEHubSellerQuoteInsights } from '@/lib/hooks/ehub/useEHubSellerQuoteInsights';

const measures = [
  ['awaitingResponse', 'Awaiting reply'], ['offersSent', 'Offers sent'], ['accepted', 'Accepted'], ['closed', 'Closed'],
] as const;

export function EHubSellerQuoteInsights({ providerId, userId }: { providerId: string; userId: string }) {
  const { colors } = useAppTheme();
  const { open, stats, busy, error, load, toggle } = useEHubSellerQuoteInsights(providerId, userId);
  return <View style={{ gap: 10, padding: 12, borderRadius: 16, borderWidth: 1, backgroundColor: colors.surface, borderColor: colors.border }}>
    <SellerButton variant="secondary" onPress={toggle} label={open ? 'Hide quote activity' : 'Show quote activity'} />
    {open ? <>
      <Text style={{ color: colors.secondaryText }}>Quote requests updated in the past 30 days for this storefront.</Text>
      {busy ? <Text accessibilityLiveRegion="polite" style={{ color: colors.secondaryText }}>Loading quote activity…</Text> : null}
      {error ? <>
        <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{error}</Text>
        <SellerButton variant="secondary" onPress={() => void load()} label="Reload activity" />
      </> : null}
      {stats ? <>
        {stats.limited ? <Text style={{ color: colors.secondaryText }}>Showing the 100 most recently updated requests.</Text> : null}
        <View style={{ gap: 8, flexDirection: 'row', flexWrap: 'wrap' }}>
          {measures.map(([key, label]) => <View key={key} style={{ minWidth: 105, flexGrow: 1, padding: 10, gap: 4, borderRadius: 12, backgroundColor: colors.control }}>
            <Text style={{ color: colors.secondaryText }}>{label}</Text>
            <Text style={{ color: colors.text, fontWeight: '800', fontSize: 16 }}>{stats[key]}</Text>
          </View>)}
        </View>
      </> : null}
    </> : null}
  </View>;
}
