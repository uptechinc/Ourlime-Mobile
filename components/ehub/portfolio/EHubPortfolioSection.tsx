import { useMemo, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { openBrowserAsync } from 'expo-web-browser';
import { FileText } from 'lucide-react-native';
import CachedImage from '@/components/ui/CachedImage';
import { ProductImageViewer } from '@/components/ehub/productDetail/ProductGallery';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import type { EHubPortfolioItem } from '@/lib/types/ehubDiscovery';

/** Opens a portfolio PDF in the in-app browser, or the phone's own browser when that is not available. */
export async function openPortfolioPdf(url: string): Promise<void> {
  try {
    await openBrowserAsync(url);
  } catch (error: unknown) {
    console.error('[openPortfolioPdf] Error:', error instanceof Error ? error.message : 'Unknown error');
    await Linking.openURL(url).catch(() => undefined);
  }
}

/** The provider page's portfolio: pictures open full screen, PDF files open in the browser. */
export function EHubPortfolioSection({ items, isTwoColumn }: { items: EHubPortfolioItem[]; isTwoColumn: boolean }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [openId, setOpenId] = useState<string | null>(null);
  const pictures = useMemo(() => items.filter(({ kind }) => kind === 'image'), [items]);
  const openIndex = pictures.findIndex(({ id }) => id === openId);
  if (!items.length) return null;

  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.title}>Portfolio</Text>
    <View style={styles.grid}>{items.map((item) => <View key={item.id} style={[styles.item, isTwoColumn ? styles.itemHalf : null]}>
      <Pressable accessibilityRole={item.kind === 'image' ? 'imagebutton' : 'link'} accessibilityLabel={item.kind === 'image' ? `View ${item.title} full screen` : `Open ${item.title}, PDF`}
        onPress={() => { if (item.kind === 'image') setOpenId(item.id); else void openPortfolioPdf(item.url); }} style={styles.media}>
        {item.kind === 'image' ? <CachedImage uri={item.url} style={styles.fill} contentFit="cover" /> : <View style={styles.pdf}>
          <FileText size={36} color={colors.mutedText} /><Text style={styles.pdfText}>Open PDF</Text>
        </View>}
      </Pressable>
      <View style={styles.text}>
        <Text style={styles.name}>{item.title}</Text>
        {item.description ? <Text style={styles.description}>{item.description}</Text> : null}
      </View>
    </View>)}</View>
    <ProductImageViewer visible={openIndex >= 0} images={pictures.map(({ url }) => url)} title="Portfolio" initialIndex={Math.max(0, openIndex)} onClose={() => setOpenId(null)} />
  </View>;
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { padding: 18, gap: 14, borderRadius: 24, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  title: { color: colors.text, fontSize: 20, fontWeight: '900' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 14 },
  item: { width: '100%', overflow: 'hidden', borderRadius: 16, borderWidth: 1, borderColor: colors.border },
  itemHalf: { width: '49%' },
  media: { width: '100%', aspectRatio: 4 / 3, backgroundColor: colors.control },
  fill: { width: '100%', height: '100%' },
  pdf: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  pdfText: { color: colors.text, fontSize: 14, fontWeight: '800' },
  text: { padding: 12, gap: 4 },
  name: { color: colors.text, fontSize: 15, fontWeight: '900' },
  description: { color: colors.mutedText, fontSize: 14, lineHeight: 20 },
});
