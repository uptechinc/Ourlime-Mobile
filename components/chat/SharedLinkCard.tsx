import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { Link2 } from 'lucide-react-native';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { extractDomain, openGraphService, type LinkPreviewData } from '@/lib/services/OpenGraphService';

type SharedLinkCardProps = { url: string; /** Shown until, or instead of, the page's own title. */ label: string; onOpen: () => void };

/** A link shared in a chat, with the picture and title of its page. */
export default function SharedLinkCard({ url, label, onOpen }: SharedLinkCardProps) {
  const { colors } = useAppTheme();
  const [loaded, setLoaded] = useState<{ url: string; preview: LinkPreviewData | null } | null>(null);
  const [failedImage, setFailedImage] = useState('');
  const domain = useMemo(() => extractDomain(url), [url]);

  useEffect(() => {
    let isCurrent = true;
    openGraphService.fetchPreview(url).catch((error: unknown) => {
      console.warn('[SharedLinkCard] Error:', error instanceof Error ? error.message : 'preview not loaded');
      return null;
    }).then((preview) => { if (isCurrent) setLoaded({ url, preview }); });
    return () => { isCurrent = false; };
  }, [url]);

  const isLoading = loaded?.url !== url;
  const preview = isLoading ? null : loaded.preview;
  const title = preview?.title || label;
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`${title}, ${domain}`} onPress={onOpen} style={styles.card}>
      {isLoading ? <Skeleton width={72} height={72} borderRadius={10} /> : preview?.image && preview.image !== failedImage ? (
        <ExpoImage source={{ uri: preview.image }} style={styles.picture} contentFit="cover" cachePolicy="memory-disk" transition={0} onError={() => setFailedImage(preview.image ?? '')} />
      ) : <View style={[styles.picture, styles.center, { backgroundColor: colors.successSurface }]}><Link2 size={24} color={colors.accentText} /></View>}
      <View style={styles.copy}>
        <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 12 }}>{preview?.siteName || domain}</Text>
        <Text numberOfLines={2} style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>{title}</Text>
        {preview?.description ? <Text numberOfLines={1} style={{ color: colors.secondaryText, fontSize: 12 }}>{preview.description}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 },
  picture: { width: 72, height: 72, borderRadius: 10 },
  center: { alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 2 },
});
