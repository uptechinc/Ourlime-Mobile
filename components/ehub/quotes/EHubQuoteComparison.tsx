import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { getQuoteComparisonFields } from '@/lib/hooks/ehub/useEHubQuotes';
import type { EHubQuoteComparison as QuoteComparison } from '@/lib/types/ehubQuotes';

type EHubQuoteComparisonProps = { comparison: QuoteComparison; inbox: string; onBack: () => void };

export function EHubQuoteComparison({ comparison, inbox, onBack }: EHubQuoteComparisonProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const router = useRouter();
  const columns = comparison.items.map((item) => ({ item, fields: getQuoteComparisonFields(item.offer) }));
  return <View style={styles.panel}>
    <Text accessibilityRole="header" style={styles.heading}>Compare quotes</Text>
    <Pressable accessibilityRole="button" style={styles.back} onPress={onBack}><Text style={styles.link}>Back to sent quotes</Text></Pressable>
    <Text style={styles.secondary}>Swipe across to compare offers. Open a quote to review its current terms and decide.</Text>
    <ScrollView horizontal nestedScrollEnabled accessibilityLabel="Quote comparison" showsHorizontalScrollIndicator>
      <View style={styles.table}>
        <View style={[styles.row, styles.header]}>
          {columns.map(({ item }) => <Pressable key={item.id} accessibilityRole="link"
            onPress={() => router.push(`${inbox}&quote=${item.id}` as Href)} style={styles.cell}>
            <Text style={styles.link}>{item.providerName}</Text>
            <Text style={styles.secondary}>{item.category} · Revision {item.offer.revision}</Text>
          </Pressable>)}
        </View>
        {columns[0]?.fields.map(({ label }, index) => <View key={label} style={styles.row}>
          {columns.map(({ item, fields }) => <View key={item.id} style={styles.cell}>
            <Text style={styles.label}>{label}</Text>
            <Text style={styles.value}>{fields[index]?.value}</Text>
          </View>)}
        </View>)}
      </View>
    </ScrollView>
  </View>;
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  panel: { gap: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 14, backgroundColor: colors.surface },
  heading: { color: colors.text, fontWeight: '800', fontSize: 19 },
  back: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
  link: { color: colors.accentText, fontWeight: '700', textDecorationLine: 'underline' },
  secondary: { color: colors.secondaryText, lineHeight: 19 },
  table: { borderWidth: 1, borderRadius: 12, borderColor: colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'stretch', borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  header: { backgroundColor: colors.successSurface },
  cell: { width: 220, minHeight: 44, padding: 10, gap: 3, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.border },
  label: { color: colors.secondaryText, fontWeight: '700', fontSize: 12 },
  value: { color: colors.text, lineHeight: 20 },
});
