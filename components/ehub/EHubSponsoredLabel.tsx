import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Info } from 'lucide-react-native';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import type { EHubSponsorshipDisclosure } from '@/lib/types/ehubDiscovery';

type EHubSponsoredLabelProps = {
  sponsorship: EHubSponsorshipDisclosure;
  /** 'dark' on a profile cover. */
  tone?: 'light' | 'dark';
};

/**
 * The website's EHubSponsoredLabel: a visible "Sponsored" label and a "Why am I seeing this?" button that shows the
 * disclosure (EHUB_SPONSORED_DISCLOSURES). Render it only where the server returned `sponsorship`, outside the card's
 * own press target.
 */
export default function EHubSponsoredLabel({ sponsorship, tone = 'light' }: EHubSponsoredLabelProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors, tone === 'dark'), [colors, tone]);
  const [open, setOpen] = useState(false);
  return <View style={styles.wrapper}>
    <View style={styles.row}>
      <View style={styles.pill}><Text style={styles.pillText}>{sponsorship.label}</Text></View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel="Why am I seeing this sponsored storefront?"
        hitSlop={8} onPress={() => setOpen((value) => !value)} style={styles.why}>
        <Info size={14} color={tone === 'dark' ? '#ffffff' : colors.secondaryText} />
        <Text style={styles.whyText}>Why am I seeing this?</Text>
      </Pressable>
    </View>
    {open ? <Text style={styles.disclosure} accessibilityLiveRegion="polite">{sponsorship.disclosure}</Text> : null}
  </View>;
}

const createStyles = (colors: AppThemeColors, dark: boolean) => StyleSheet.create({
  wrapper: { gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  pill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, borderWidth: 1, borderColor: dark ? 'rgba(255,255,255,0.4)' : colors.warningBorder, backgroundColor: dark ? 'rgba(2,6,23,0.6)' : colors.warningSurface },
  pillText: { color: dark ? '#ffffff' : colors.warningText, fontSize: 11, fontWeight: '900', letterSpacing: 0.6, textTransform: 'uppercase' },
  why: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 4 },
  whyText: { color: dark ? '#ffffff' : colors.secondaryText, fontSize: 12, fontWeight: '700', textDecorationLine: 'underline' },
  disclosure: { color: dark ? 'rgba(255,255,255,0.85)' : colors.secondaryText, fontSize: 12, lineHeight: 18 },
});
