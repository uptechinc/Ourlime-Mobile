import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Award, Heart, Lock, Megaphone } from 'lucide-react-native';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useEHubSellerGrow } from '@/lib/hooks/ehub/useEHubGrow';
import { EHubNotice } from '@/components/ehub/EHubParts';
import { SellerButton } from '@/components/ehub/EHubSellerFormParts';
import { EHUB_MAX_ACTIVE_SHOWCASES_PER_STORE, EHUB_MAX_LINKED_CREDENTIALS, type EHubOwnShowcase, type EHubSellerGrowRequest } from '@/lib/types/ehubGrow';

const STATUS_LABEL: Record<EHubOwnShowcase['status'], string> = { pending: 'Waiting for the Community', approved: 'Showcased', declined: 'Declined', removed: 'Removed' };

function formatDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) || date.getTime() === 0 ? '' : date.toDateString();
}

/**
 * The website's EHubSellerGrowPanel for Seller Center (owner only; EHUB_GROW_SHOWCASES): the follower count (a number,
 * never names), Community showcase requests and linked Ourlime certificates. Renders nothing while the feature is off.
 */
export default function EHubSellerGrowPanel({ storeId }: { storeId: string }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { enabled, data, isLoading, error, reload, run, isWorking } = useEHubSellerGrow(storeId);
  const [communityId, setCommunityId] = useState('');
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [removeTarget, setRemoveTarget] = useState<EHubOwnShowcase | null>(null);
  if (!enabled) return null;

  const perform = async (body: EHubSellerGrowRequest, success: string): Promise<boolean> => {
    setNotice(null);
    try {
      await run(body);
      setNotice({ tone: 'success', text: success });
      return true;
    } catch (actionError: unknown) {
      console.error('[EHubSellerGrowPanel.perform] Error:', actionError instanceof Error ? actionError.message : 'Unknown error');
      setNotice({ tone: 'error', text: actionError instanceof Error && actionError.message ? actionError.message : 'Unable to update Grow settings.' });
      return false;
    }
  };

  const active = data?.showcases.filter((showcase) => showcase.status === 'pending' || showcase.status === 'approved') ?? [];
  const requestable = data?.communities.filter((community) => !active.some((showcase) => showcase.communityId === community.communityId)) ?? [];
  const linkedCodes = data?.credentials.filter((credential) => credential.linked).map((credential) => credential.code) ?? [];

  return <View style={styles.card}>
    <View style={styles.titleRow}>
      <Megaphone size={20} color={colors.accentText} />
      <Text accessibilityRole="header" style={styles.cardTitle}>Grow</Text>
    </View>
    <Text style={styles.muted}>Ask Communities you belong to to feature this storefront, and show your Ourlime certificates. A Community&apos;s owner or an admin decides; showcases in private Communities are never shown publicly.</Text>
    {notice ? <EHubNotice tone={notice.tone} text={notice.text} actionLabel="Dismiss" onAction={() => setNotice(null)} /> : null}
    {isLoading && !data ? <View style={styles.loading} accessibilityLabel="Loading Grow settings"><ActivityIndicator color={colors.accent} /></View>
      : error ? <EHubNotice tone="error" text={error} actionLabel="Try again" onAction={reload} />
        : data ? <>
          <View style={styles.metric} accessible accessibilityLabel={`${data.followerCount} ${data.followerCount === 1 ? 'follower' : 'followers'}`}>
            <Heart size={18} color={colors.accentText} />
            <Text style={styles.metricValue}>{data.followerCount}</Text>
            <Text style={[styles.small, styles.flex]}>{data.followerCount === 1 ? 'follower' : 'followers'}. You see the number only; followers are not sent messages.</Text>
          </View>

          <Text accessibilityRole="header" style={styles.label}>Community showcases</Text>
          {requestable.length > 0 && active.length < EHUB_MAX_ACTIVE_SHOWCASES_PER_STORE ? <>
            <View accessibilityRole="radiogroup" accessibilityLabel="Community" style={styles.list}>
              {requestable.map((community) => {
                const selected = communityId === community.communityId;
                return <Pressable key={community.communityId} accessibilityRole="radio" accessibilityState={{ selected, disabled: isWorking }} disabled={isWorking}
                  onPress={() => setCommunityId(community.communityId)} style={[styles.option, selected ? styles.optionSelected : null]}>
                  <Text style={styles.name}>{community.communityName}</Text>
                  {community.isPrivate ? <Text style={styles.small}>private</Text> : null}
                </Pressable>;
              })}
            </View>
            <View style={styles.row}>
              <SellerButton compact label="Ask to be showcased" isLoading={isWorking && !removeTarget} disabled={isWorking || !communityId}
                onPress={() => void perform({ action: 'request_showcase', storeId, communityId }, "Request sent. The Community's owner and admins will decide.").then((ok) => { if (ok) setCommunityId(''); })} />
            </View>
          </> : <Text style={styles.small}>{active.length >= EHUB_MAX_ACTIVE_SHOWCASES_PER_STORE ? `A storefront can have up to ${EHUB_MAX_ACTIVE_SHOWCASES_PER_STORE} showcases and requests at a time.` : 'Join a Community to ask it to showcase this storefront.'}</Text>}
          {data.showcases.length === 0 ? <View style={styles.empty}><Text style={styles.muted}>No showcase requests yet.</Text></View>
            : <View style={styles.list}>{data.showcases.map((showcase) => <View key={showcase.id} style={styles.listRow}>
              <View style={styles.flex}>
                <Text style={styles.name}>{showcase.communityName}</Text>
                {showcase.communityIsPrivate ? <View style={styles.titleRow}><Lock size={12} color={colors.mutedText} /><Text style={styles.small}>private, not shown publicly</Text></View> : null}
                <Text style={styles.small}>{STATUS_LABEL[showcase.status]} · asked {formatDate(showcase.requestedAt)}{showcase.removedBy === 'community' ? ' · removed by the Community' : ''}{showcase.canRequestAgainAt ? ` · ask again from ${formatDate(showcase.canRequestAgainAt)}` : ''}</Text>
              </View>
              {showcase.status === 'pending' || showcase.status === 'approved'
                ? <SellerButton compact variant="secondary" label={showcase.status === 'pending' ? 'Withdraw' : 'Remove'} disabled={isWorking} onPress={() => setRemoveTarget(showcase)} /> : null}
            </View>)}</View>}

          <View style={styles.titleRow}><Award size={16} color={colors.accentText} /><Text accessibilityRole="header" style={styles.label}>eLearning credentials</Text></View>
          <Text style={styles.small}>Certificates you show on your own profile. Up to {EHUB_MAX_LINKED_CREDENTIALS}; one you hide or that is revoked disappears from your storefront too.</Text>
          {data.credentials.length === 0 ? <View style={styles.empty}><Text style={styles.muted}>No certificates on your profile yet.</Text></View>
            : <View style={styles.list}>{data.credentials.map((credential) => {
              const disabled = isWorking || (!credential.linked && linkedCodes.length >= EHUB_MAX_LINKED_CREDENTIALS);
              return <Pressable key={credential.code} accessibilityRole="checkbox" accessibilityState={{ checked: credential.linked, disabled }} disabled={disabled}
                onPress={() => {
                  const next = credential.linked ? linkedCodes.filter((code) => code !== credential.code) : [...linkedCodes, credential.code];
                  void perform({ action: 'set_credentials', storeId, codes: next }, 'Credentials updated.');
                }} style={[styles.option, credential.linked ? styles.optionSelected : null, disabled ? styles.disabled : null]}>
                <Text style={styles.name}>{credential.linked ? '✓ ' : ''}{credential.courseTitle}</Text>
                <Text style={styles.small}>{credential.label}</Text>
              </Pressable>;
            })}</View>}
        </> : null}
    <CustomModal visible={removeTarget !== null} type="warning" title={removeTarget?.status === 'pending' ? 'Withdraw this request?' : 'Remove this showcase?'}
      message={removeTarget ? `${removeTarget.communityName} will no longer ${removeTarget.status === 'pending' ? 'see this request' : 'feature this storefront'}. You can ask again later.` : ''}
      confirmText={removeTarget?.status === 'pending' ? 'Withdraw' : 'Remove'} cancelText="Keep" isLoading={isWorking}
      onConfirm={() => { if (removeTarget) void perform({ action: 'remove_showcase', storeId, communityId: removeTarget.communityId }, 'Showcase removed.').then(() => setRemoveTarget(null)); }}
      onCancel={() => setRemoveTarget(null)} onClose={() => { if (!isWorking) setRemoveTarget(null); }} />
  </View>;
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: { padding: 16, gap: 10, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cardTitle: { color: colors.text, fontSize: 20, fontWeight: '900' },
  label: { color: colors.mutedText, fontSize: 12, fontWeight: '900', letterSpacing: 1.4, textTransform: 'uppercase' },
  muted: { color: colors.mutedText, fontSize: 14, lineHeight: 20 },
  small: { color: colors.mutedText, fontSize: 12, lineHeight: 17 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  loading: { paddingVertical: 20, alignItems: 'center' },
  empty: { padding: 16, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  list: { gap: 8 },
  listRow: { padding: 12, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  option: { minHeight: 48, padding: 12, justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.border },
  optionSelected: { borderColor: colors.accent, backgroundColor: colors.successSurface },
  disabled: { opacity: 0.55 },
  name: { color: colors.text, fontSize: 15, fontWeight: '800' },
  metric: { padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, backgroundColor: colors.control },
  metricValue: { color: colors.text, fontSize: 22, fontWeight: '900' },
});
