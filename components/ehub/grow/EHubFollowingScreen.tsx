import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import { Heart, Lock, Store } from 'lucide-react-native';
import PageHeader from '@/components/ui/PageHeader';
import CachedImage from '@/components/ui/CachedImage';
import EHubSectionNav from '@/components/ehub/EHubSectionNav';
import { EHubEmptyState, EHubNotice, useEHubLayout } from '@/components/ehub/EHubParts';
import { SellerButton } from '@/components/ehub/EHubSellerFormParts';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useEHubFollowedStores } from '@/lib/hooks/ehub/useEHubGrow';
import type { EHubFollowedStore } from '@/lib/types/ehubGrow';

/**
 * The website's /ehub/showcases/following: the storefronts the member follows. Only they see this list; storefronts
 * see a count, never who, and send no messages. Unfollow at any time.
 */
export default function EHubFollowingScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const layout = useEHubLayout();
  const styles = useMemo(() => createStyles(colors, layout.gutter), [colors, layout.gutter]);
  const { enabled, ready, isSignedIn, stores, isLoading, error, reload, unfollow } = useEHubFollowedStores();
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const handleUnfollow = async (store: EHubFollowedStore): Promise<void> => {
    setWorkingId(store.storeId);
    setNotice(null);
    try {
      await unfollow(store);
      setNotice({ tone: 'success', text: `You no longer follow ${store.storeName}.` });
    } catch (unfollowError: unknown) {
      console.error('[EHubFollowingScreen.handleUnfollow] Error:', unfollowError instanceof Error ? unfollowError.message : 'Unknown error');
      setNotice({ tone: 'error', text: unfollowError instanceof Error && unfollowError.message ? unfollowError.message : 'Unable to unfollow.' });
    } finally {
      setWorkingId(null);
    }
  };

  const content = (() => {
    if (!ready || (enabled && isLoading)) return <View style={styles.loading} accessibilityLabel="Loading the storefronts you follow"><ActivityIndicator color={colors.accent} /></View>;
    if (!enabled) return <EHubEmptyState icon={<Heart size={38} color={colors.mutedText} />} title="Following storefronts is not available yet" />;
    if (!isSignedIn) return <EHubEmptyState icon={<Lock size={38} color={colors.mutedText} />} title="Sign in to see the storefronts you follow" actionLabel="Sign in" onAction={() => router.push('/(auth)/login')} />;
    if (error) return <EHubNotice tone="error" text={error} actionLabel="Try again" onAction={reload} />;
    if (stores.length === 0) return <EHubEmptyState icon={<Heart size={38} color={colors.mutedText} />} title="You don't follow any storefronts yet" body="Use Follow on a provider's page." actionLabel="Discover providers" onAction={() => router.push('/ehub/discover' as Href)} />;
    return <View style={styles.list}>{stores.map((store) => <View key={store.storeId} style={styles.listRow}>
      <View style={styles.logo}>{store.logoUrl ? <CachedImage uri={store.logoUrl} style={styles.fill} accessibilityLabel="" /> : <Store size={18} color={colors.mutedText} />}</View>
      <Pressable accessibilityRole="link" accessibilityState={{ disabled: !store.available }} disabled={!store.available} style={styles.flex}
        onPress={() => router.push(`/ehub/providers/${encodeURIComponent(store.providerId)}` as Href)}>
        <Text style={styles.name}>{store.storeName}</Text>
        {!store.available ? <Text style={styles.small}>Not available right now</Text> : null}
      </Pressable>
      <SellerButton compact variant="secondary" label="Unfollow" isLoading={workingId === store.storeId} disabled={workingId === store.storeId} onPress={() => void handleUnfollow(store)} />
    </View>)}</View>;
  })();

  return <SafeAreaView /* discipline-exempt safe-area-edges: the page header applies the top inset */ edges={['left', 'right']} style={styles.screen}>
    <PageHeader title="Following" onBackPress={() => router.back()} />
    <EHubSectionNav currentLabel="Following" />
    <ScrollView refreshControl={<RefreshControl refreshing={false} onRefresh={reload} tintColor={colors.accent} />} contentContainerStyle={styles.scroll}>
      <View style={[styles.body, { width: layout.contentWidth }]}>
        <Text style={styles.eyebrow}>E-Hub</Text>
        <Text accessibilityRole="header" style={styles.title}>Storefronts you follow</Text>
        <Text style={styles.muted}>Only you see this list. Storefronts see how many people follow them, never who, and do not send you messages.</Text>
        {notice ? <EHubNotice tone={notice.tone} text={notice.text} actionLabel="Dismiss" onAction={() => setNotice(null)} /> : null}
        {content}
      </View>
      <CopyrightFooter />
    </ScrollView>
  </SafeAreaView>;
}

const createStyles = (colors: AppThemeColors, gutter: number) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  scroll: { alignItems: 'center', paddingBottom: 48 },
  body: { paddingHorizontal: gutter, paddingTop: 16, gap: 12 },
  eyebrow: { color: colors.accentText, fontSize: 11, fontWeight: '900', letterSpacing: 1.6, textTransform: 'uppercase' },
  title: { color: colors.text, fontSize: 27, fontWeight: '900' },
  muted: { color: colors.mutedText, fontSize: 14, lineHeight: 20 },
  small: { color: colors.mutedText, fontSize: 12, lineHeight: 17 },
  loading: { paddingVertical: 32, alignItems: 'center' },
  list: { gap: 8 },
  listRow: { padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  logo: { width: 42, height: 42, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.control },
  fill: { width: '100%', height: '100%' },
  flex: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center' },
  name: { color: colors.text, fontSize: 15, fontWeight: '900' },
});
