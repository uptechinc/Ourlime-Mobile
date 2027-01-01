import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter, type Href } from 'expo-router';
import { Lock, Store, Users } from 'lucide-react-native';
import PageHeader from '@/components/ui/PageHeader';
import CustomModal from '@/components/ui/CustomModal';
import CachedImage from '@/components/ui/CachedImage';
import EHubSectionNav from '@/components/ehub/EHubSectionNav';
import { EHubEmptyState, EHubNotice, useEHubLayout } from '@/components/ehub/EHubParts';
import { SellerButton } from '@/components/ehub/EHubSellerFormParts';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useEHubShowcaseReview } from '@/lib/hooks/ehub/useEHubGrow';
import type { EHubCommunityShowcase, EHubShowcaseDecisionRequest } from '@/lib/types/ehubGrow';

type Pending = { showcase: EHubCommunityShowcase; communityName: string; action: EHubShowcaseDecisionRequest['action'] };

const CONFIRM: Record<EHubShowcaseDecisionRequest['action'], { title: string; text: string; type: 'info' | 'warning' | 'danger'; button: string }> = {
  approve: { title: 'Approve this showcase?', text: 'The storefront will show "Featured in" this Community, marked as Community-approved. A private Community is never named publicly.', type: 'info', button: 'Approve' },
  decline: { title: 'Decline this request?', text: 'The storefront can ask again after 30 days.', type: 'warning', button: 'Decline' },
  remove: { title: 'Remove this showcase?', text: 'The storefront will stop showing this Community straight away. It can ask again after 30 days.', type: 'danger', button: 'Remove' },
};

function formatDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) || date.getTime() === 0 ? '' : date.toDateString();
}

/**
 * The website's /ehub/showcases/review: showcase requests for the Communities the member owns or administers. Only a
 * Community's owner or an admin can approve, decline or remove, and never for their own storefront.
 */
export default function EHubShowcaseReviewScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const layout = useEHubLayout();
  const styles = useMemo(() => createStyles(colors, layout.gutter), [colors, layout.gutter]);
  const { enabled, ready, isSignedIn, data, isLoading, error, reload, decide, isWorking } = useEHubShowcaseReview();
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const confirm = async (): Promise<void> => {
    if (!pending) return;
    setNotice(null);
    try {
      await decide({ showcaseId: pending.showcase.id, action: pending.action });
      setNotice({ tone: 'success', text: pending.action === 'approve' ? 'Showcase approved.' : pending.action === 'decline' ? 'Request declined.' : 'Showcase removed.' });
    } catch (decideError: unknown) {
      console.error('[EHubShowcaseReviewScreen.confirm] Error:', decideError instanceof Error ? decideError.message : 'Unknown error');
      setNotice({ tone: 'error', text: decideError instanceof Error && decideError.message ? decideError.message : 'Unable to update this showcase.' });
    } finally {
      setPending(null);
    }
  };

  const content = (() => {
    if (!ready || (enabled && isLoading && !data)) return <View style={styles.loading} accessibilityLabel="Loading showcase requests"><ActivityIndicator color={colors.accent} /></View>;
    if (!enabled) return <EHubEmptyState icon={<Users size={38} color={colors.mutedText} />} title="Community showcases are not available yet" />;
    if (!isSignedIn) return <EHubEmptyState icon={<Lock size={38} color={colors.mutedText} />} title="Sign in to review showcase requests" actionLabel="Sign in" onAction={() => router.push('/(auth)/login')} />;
    if (error) return <EHubNotice tone="error" text={error} actionLabel="Try again" onAction={reload} />;
    if (!data || data.communities.length === 0) return <EHubEmptyState icon={<Users size={38} color={colors.mutedText} />} title="You don't own or administer any Communities" />;
    return data.communities.map((community) => <View key={community.communityId} style={styles.card}>
      <View style={styles.titleRow}>
        <Users size={18} color={colors.accentText} />
        <Text accessibilityRole="header" style={styles.cardTitle}>{community.communityName}</Text>
      </View>
      {community.isPrivate ? <Text style={styles.small}>Private: approved showcases are not shown publicly.</Text> : null}
      {[{ label: 'Waiting for a decision', rows: community.pending }, { label: 'Showcased', rows: community.approved }].map((group) => <View key={group.label} style={styles.group}>
        <Text style={styles.label}>{group.label} ({group.rows.length})</Text>
        {group.rows.length === 0 ? <Text style={styles.small}>None.</Text> : group.rows.map((showcase) => <View key={showcase.id} style={styles.listRow}>
          <View style={styles.logo}>{showcase.logoUrl ? <CachedImage uri={showcase.logoUrl} style={styles.fill} accessibilityLabel="" /> : <Store size={18} color={colors.mutedText} />}</View>
          <Pressable accessibilityRole="link" style={styles.flex} onPress={() => router.push(`/ehub/providers/${encodeURIComponent(showcase.providerId)}` as Href)}>
            <Text style={styles.name}>{showcase.storeName}</Text>
            <Text style={styles.small}>{showcase.status === 'pending' ? `Asked ${formatDate(showcase.requestedAt)}` : `Approved ${formatDate(showcase.decidedAt)}`}</Text>
          </Pressable>
          <View style={styles.row}>
            {showcase.status === 'pending' ? <>
              <SellerButton compact label="Approve" disabled={isWorking} onPress={() => setPending({ showcase, communityName: community.communityName, action: 'approve' })} />
              <SellerButton compact variant="secondary" label="Decline" disabled={isWorking} onPress={() => setPending({ showcase, communityName: community.communityName, action: 'decline' })} />
            </> : <SellerButton compact variant="secondary" label="Remove" disabled={isWorking} onPress={() => setPending({ showcase, communityName: community.communityName, action: 'remove' })} />}
          </View>
        </View>)}
      </View>)}
    </View>);
  })();

  return <SafeAreaView /* discipline-exempt safe-area-edges: the page header applies the top inset */ edges={['left', 'right']} style={styles.screen}>
    <PageHeader title="Showcase requests" onBackPress={() => router.back()} />
    <EHubSectionNav currentLabel="Showcase requests" />
    <ScrollView refreshControl={<RefreshControl refreshing={isLoading && Boolean(data)} onRefresh={reload} tintColor={colors.accent} />} contentContainerStyle={styles.scroll}>
      <View style={[styles.body, { width: layout.contentWidth }]}>
        <Text style={styles.eyebrow}>E-Hub</Text>
        <Text accessibilityRole="header" style={styles.title}>Showcase requests</Text>
        <Text style={styles.muted}>Storefronts owned by members of your Communities can ask to be featured. As the Community&apos;s owner or an admin, you decide. You cannot approve your own storefront.</Text>
        {notice ? <EHubNotice tone={notice.tone} text={notice.text} actionLabel="Dismiss" onAction={() => setNotice(null)} /> : null}
        {content}
      </View>
      <CopyrightFooter />
    </ScrollView>
    <CustomModal visible={pending !== null} type={pending ? CONFIRM[pending.action].type : 'info'} title={pending ? CONFIRM[pending.action].title : ''}
      message={pending ? `${pending.showcase.storeName} in ${pending.communityName}. ${CONFIRM[pending.action].text}` : ''}
      confirmText={pending ? CONFIRM[pending.action].button : 'OK'} cancelText="Cancel" isLoading={isWorking}
      onConfirm={() => void confirm()} onCancel={() => setPending(null)} onClose={() => { if (!isWorking) setPending(null); }} />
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
  label: { color: colors.mutedText, fontSize: 12, fontWeight: '900', letterSpacing: 1.2, textTransform: 'uppercase' },
  loading: { paddingVertical: 32, alignItems: 'center' },
  card: { padding: 16, gap: 10, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { color: colors.text, fontSize: 18, fontWeight: '900', flexShrink: 1 },
  group: { gap: 8 },
  listRow: { padding: 12, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  logo: { width: 38, height: 38, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderRadius: 10, backgroundColor: colors.control },
  fill: { width: '100%', height: '100%' },
  flex: { flex: 1, minWidth: 120, minHeight: 44, justifyContent: 'center' },
  name: { color: colors.text, fontSize: 15, fontWeight: '900' },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
});
