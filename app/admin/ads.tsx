import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Linking, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { toast } from 'sonner-native';
import AdminScreen from '@/components/admin/AdminScreen';
import AdminToolbar from '@/components/admin/AdminToolbar';
import AdminListRow from '@/components/admin/AdminListRow';
import AdminState from '@/components/admin/AdminState';
import AdminDialog from '@/components/admin/AdminDialog';
import AdminButton from '@/components/admin/AdminButton';
import { AdminReasonField } from '@/components/admin/AdminReviewCard';
import { AD_CATEGORY_LABELS, AD_STATUS_LABELS, adPilotService, formatAdCount, type AdReviewAction, type ReviewAdCampaign } from '@/lib/services/AdPilotService';
import { radius, space, type } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

const ACTION_LABELS: Record<AdReviewAction, string> = {
  approve: 'Approve', reject: 'Decline', request_changes: 'Request changes', remove: 'Remove',
};

export default function AdminAdsRoute() {
  const { reviewId } = useLocalSearchParams<{ reviewId?: string }>();
  const { colors } = useAppTheme();
  const [scope, setScope] = useState<'pending' | 'all'>('pending');
  const [search, setSearch] = useState('');
  const [campaigns, setCampaigns] = useState<ReviewAdCampaign[]>([]);
  const [selected, setSelected] = useState<ReviewAdCampaign | null>(null);
  const [action, setAction] = useState<AdReviewAction | null>(null);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);
  const decisionBusy = useRef(false);

  const load = useCallback(async () => {
    const generation = ++request.current;
    setLoading(true);
    setError(null);
    try {
      const records = await adPilotService.reviewQueue(scope);
      if (generation !== request.current) return;
      setCampaigns(records);
      if (reviewId) setSelected(records.find(record => record.id === reviewId) ?? null);
    } catch (failure: unknown) {
      if (generation === request.current) setError(failure instanceof Error ? failure.message : 'Sponsored posts could not be loaded.');
    } finally {
      if (generation === request.current) setLoading(false);
    }
  }, [scope, reviewId]);

  useEffect(() => { const requestRef = request; void load(); return () => { ++requestRef.current; }; }, [load]);

  const visible = campaigns.filter(campaign => (!reviewId || campaign.id === reviewId)
    && `${campaign.businessName} ${campaign.creative.headline} ${campaign.creative.body}`.toLowerCase().includes(search.trim().toLowerCase()));

  const handleDecision = async () => {
    if (!selected || !action || decisionBusy.current || (action !== 'approve' && reason.trim().length < 5)) return;
    decisionBusy.current = true;
    setBusy(true);
    try {
      await adPilotService.decide(action, selected.id, reason.trim());
      setSelected(null);
      setAction(null);
      setReason('');
      toast.success('Review saved');
      await load();
    } catch (failure: unknown) {
      toast.error(failure instanceof Error ? failure.message : 'Could not save the review.');
    } finally {
      decisionBusy.current = false;
      setBusy(false);
    }
  };

  // The server gives null for a count under 10. A post still in review has no results yet.
  const facts = !selected ? [] : [
    { label: 'Category', value: AD_CATEGORY_LABELS[selected.category] ?? '' },
    { label: 'Picture description', value: selected.creative.imageAlt },
    { label: 'Runs', value: `${new Date(selected.startsAt).toLocaleString()} to ${new Date(selected.endsAt).toLocaleString()}` },
    { label: 'Last decision', value: selected.review?.reason ?? '' },
    ...(selected.status === 'submitted' ? [] : [
      { label: 'Times shown', value: formatAdCount(selected.stats.impressions) },
      { label: 'People reached', value: formatAdCount(selected.stats.reach) },
      { label: 'Clicks', value: formatAdCount(selected.stats.clicks) },
      { label: 'Members who hid it', value: formatAdCount(selected.stats.hides) },
    ]),
  ].filter(fact => fact.value);

  return (
    <AdminScreen title="Sponsored posts" subtitle="Review advertising" onRefresh={load} refreshing={loading}
      state={loading ? { kind: 'loading', variant: 'list' } : error ? { kind: 'error', message: error } : { kind: 'ready' }}
      toolbar={<AdminToolbar search={{ value: search, placeholder: 'Search sponsored posts', onChange: setSearch }}
        segments={{ value: scope, options: [{ value: 'pending', label: 'Waiting' }, { value: 'all', label: 'All' }], onChange: value => { setSelected(null); setScope(value === 'all' ? 'all' : 'pending'); } }}
        resultSummary={`${visible.length} ${campaigns.length >= 100 ? 'loaded ' : ''}campaigns`} />}>
      <View style={{ gap: space.sm }}>
        {visible.map(campaign => <AdminListRow key={campaign.id} title={campaign.creative.headline} subtitle={campaign.businessName}
          status={{ label: AD_STATUS_LABELS[campaign.displayStatus], tone: campaign.status === 'submitted' ? 'pending' : 'neutral' }}
          leading={{ kind: 'icon', name: 'flag' }} onPress={() => { setSelected(campaign); setAction(null); setReason(''); }} />)}
        {!visible.length && <AdminState kind="empty" title="No sponsored posts to review" />}
      </View>
      <AdminDialog visible={Boolean(selected)} title={selected?.creative.headline || 'Sponsored post'} tone={action === 'approve' ? 'positive' : action === 'reject' || action === 'remove' ? 'danger' : 'pending'}
        confirmLabel={action ? ACTION_LABELS[action] : undefined} confirmDisabled={!action || (action !== 'approve' && reason.trim().length < 5)}
        onConfirm={action ? () => void handleDecision() : undefined} busy={busy} onClose={() => { if (!busy) { setSelected(null); setAction(null); setReason(''); } }}>
        {selected ? <View style={{ gap: space.md }}>
          <Text style={[type.body, { color: colors.text }]}>{selected.businessName} · {AD_STATUS_LABELS[selected.displayStatus]}</Text>
          {selected.creative.imageUrl ? <Image source={{ uri: selected.creative.imageUrl }} accessibilityLabel={selected.creative.imageAlt} style={{ width: '100%', height: 180, borderRadius: radius.md }} resizeMode="contain" /> : null}
          <Text style={[type.body, { color: colors.text }]}>{selected.creative.body}</Text>
          <AdminButton label={`${selected.creative.callToAction}: open the link`} icon="external-link" accessibilityLabel={`Open the advertiser's link, ${selected.destination}`}
            onPress={() => { Linking.openURL(selected.destination).catch(() => toast.error('The link could not be opened.')); }} />
          <Text selectable style={[type.meta, { color: colors.mutedText }]}>{selected.destination}</Text>
          {facts.map(fact => <View key={fact.label}>
            <Text style={[type.label, { color: colors.mutedText }]}>{fact.label}</Text>
            <Text style={[type.body, { color: colors.text }]}>{fact.value}</Text>
          </View>)}
          <Text style={[type.body, { color: colors.mutedText }]}>Submitted {new Date(selected.submittedAt).toLocaleString()}</Text>
          {selected.status === 'submitted' ? <View style={{ gap: space.sm }}>
            <AdminButton label="Approve" tone="positive" disabled={busy} onPress={() => setAction('approve')} />
            <AdminButton label="Request changes" tone="pending" disabled={busy} onPress={() => setAction('request_changes')} />
            <AdminButton label="Decline" tone="danger" disabled={busy} onPress={() => setAction('reject')} />
          </View> : selected.status === 'approved' || selected.status === 'paused' ? <AdminButton label="Remove" tone="danger" disabled={busy} onPress={() => setAction('remove')} /> : null}
          {action ? <AdminReasonField label={action === 'approve' ? 'Review note (optional)' : 'Reason for advertiser'} value={reason} onChangeText={setReason} maxLength={500} editable={!busy} /> : null}
        </View> : null}
      </AdminDialog>
    </AdminScreen>
  );
}
