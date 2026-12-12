import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { toast } from 'sonner-native';
import AdminButton from '@/components/admin/AdminButton';
import AdminDialog from '@/components/admin/AdminDialog';
import AdminReviewCard, { AdminReasonField } from '@/components/admin/AdminReviewCard';
import AdminScreen, { type AdminScreenState } from '@/components/admin/AdminScreen';
import AdminState from '@/components/admin/AdminState';
import AdminToolbar from '@/components/admin/AdminToolbar';
import { space, type AdminToneName } from '@/lib/admin/adminTokens';
import { adminEHubService } from '@/lib/services/AdminEHubService';
import type { EHubAdminListingReviewItem } from '@/lib/types/ehubSeller';
import type { EHubListingReviewStatus } from '@/lib/utils/ehubRegulatedCategories';

const STATUS_LABELS: { [status in EHubListingReviewStatus]: string } = { pending: 'Waiting', approved: 'Approved', rejected: 'Rejected' };
const STATUS_TONES: { [status in EHubListingReviewStatus]: AdminToneName } = { pending: 'pending', approved: 'positive', rejected: 'danger' };
const REASON_MIN_LENGTH = 5;

const formatPrice = (value: number): string => `TT$${value.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const formatDate = (value: string | null): string => (value ? new Date(value).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

/**
 * E-Hub listing review for administrators: listings in regulated categories stay hidden until approved. Approve
 * publishes them; Reject needs a reason the seller sees. The server re-checks the administrator and the pending state.
 */
export default function AdminEHubListingReviewWorkspace() {
	const router = useRouter();
	const [status, setStatus] = useState<EHubListingReviewStatus>('pending');
	const [items, setItems] = useState<EHubAdminListingReviewItem[]>([]);
	const [cursor, setCursor] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [error, setError] = useState('');
	const [pending, setPending] = useState<{ item: EHubAdminListingReviewItem; decision: 'approve' | 'reject' } | null>(null);
	const [reason, setReason] = useState('');
	const [decisionError, setDecisionError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const requestRef = useRef(0);

	const load = useCallback(async (mode: 'initial' | 'refresh' | 'more', after: string | null = null): Promise<void> => {
		const requestId = requestRef.current + 1;
		requestRef.current = requestId;
		if (mode === 'refresh') setRefreshing(true); else setLoading(true);
		setError('');
		try {
			const page = await adminEHubService.listListingReviews(status, mode === 'more' ? after : null);
			if (requestRef.current !== requestId) return;
			setItems((current) => (mode === 'more' ? [...current, ...page.items] : page.items));
			setCursor(page.nextCursor);
		} catch (loadError: unknown) {
			console.error('[AdminEHubListingReviewWorkspace.load] Error:', loadError instanceof Error ? loadError.message : 'Unknown error');
			if (requestRef.current === requestId) setError(loadError instanceof Error ? loadError.message : 'The review queue could not be loaded.');
		} finally {
			if (requestRef.current === requestId) { setLoading(false); setRefreshing(false); }
		}
	}, [status]);

	useEffect(() => { void load('initial'); }, [load]);

	const handleDecide = async (): Promise<void> => {
		if (!pending || busy) return;
		if (pending.decision === 'reject' && reason.trim().length < REASON_MIN_LENGTH) {
			setDecisionError('Give the seller a reason of at least 5 characters.');
			return;
		}
		setBusy(true);
		setDecisionError(null);
		try {
			const decided = await adminEHubService.decideListingReview({ productId: pending.item.productId, decision: pending.decision, reason: reason.trim() || undefined });
			setItems((current) => current.filter((item) => item.productId !== decided.productId));
			toast.success(decided.status === 'approved' ? `${decided.title} is approved and public.` : `${decided.title} was rejected. The seller sees your reason.`);
			setPending(null);
			setReason('');
		} catch (decideError: unknown) {
			setDecisionError(decideError instanceof Error ? decideError.message : 'The decision could not be saved.');
		} finally {
			setBusy(false);
		}
	};

	const state: AdminScreenState = loading && !items.length ? { kind: 'loading', variant: 'list' }
		: error && !items.length ? { kind: 'error', message: error }
			: !items.length ? { kind: 'empty', title: status === 'pending' ? 'No listings waiting' : `No ${STATUS_LABELS[status].toLowerCase()} listings`, description: status === 'pending' ? 'Regulated listings appear here when sellers publish them.' : undefined, icon: 'shield' }
				: { kind: 'ready' };

	return (
		<AdminScreen
			title="E-Hub listing review"
			subtitle="Regulated categories need approval"
			state={state}
			refreshing={refreshing}
			onRefresh={() => load('refresh')}
			toolbar={(
				<AdminToolbar
					segments={{
						value: status,
						options: (Object.keys(STATUS_LABELS) as EHubListingReviewStatus[]).map((option) => ({ value: option, label: STATUS_LABELS[option] })),
						onChange: (next) => setStatus(next as EHubListingReviewStatus),
					}}
					resultSummary={items.length ? `${items.length}${cursor ? ' loaded' : ''}` : undefined}
				/>
			)}
		>
			<View style={{ gap: space.md }}>
				{error && items.length ? <AdminState kind="inlineError" message={error} onRetry={() => void load('refresh')} /> : null}
				{items.map((item) => (
					<AdminReviewCard
						key={item.productId}
						title={item.title}
						subtitle={`${item.storeName} · ${item.ownerName}`}
						meta={[formatPrice(item.price), formatDate(item.requestedAt) ? `Requested ${formatDate(item.requestedAt)}` : ''].filter(Boolean).join(' · ')}
						status={{ label: STATUS_LABELS[item.status], tone: STATUS_TONES[item.status] }}
						media={item.imageUrl ? { kind: 'cover', uri: item.imageUrl, label: item.title } : undefined}
						details={[
							// The server falls back to the words "Regulated category" when no label was stored; skip that echo of the field name.
							{ label: 'Regulated category', value: item.regulatedCategory.trim().toLowerCase() === 'regulated category' ? '' : item.regulatedCategory },
							{ label: 'Category', value: item.category },
							{ label: 'Description', value: item.description },
							{ label: 'Rejection reason', value: item.reason ?? '' },
						]}
						onPress={() => router.push(`/ehub/products/${encodeURIComponent(item.productId)}` as Href)}
						accessibilityHint="Opens the listing"
						inlineAction={item.status === 'pending' ? { key: 'approve', label: 'Approve', icon: 'check', tone: 'positive', onPress: () => { setReason(''); setDecisionError(null); setPending({ item, decision: 'approve' }); } } : undefined}
						overflowActions={item.status === 'pending' ? [{ key: 'reject', label: 'Reject…', icon: 'x', tone: 'danger', onPress: () => { setReason(''); setDecisionError(null); setPending({ item, decision: 'reject' }); } }] : undefined}
					/>
				))}
				{cursor ? <AdminButton label={loading ? 'Loading…' : 'Load more'} icon="chevron-down" tone="neutral" busy={loading} fullWidth onPress={() => void load('more', cursor)} /> : null}
			</View>
			<AdminDialog
				visible={Boolean(pending)}
				title={pending?.decision === 'approve' ? 'Approve this listing?' : 'Reject this listing?'}
				description={pending ? (pending.decision === 'approve'
					? `${pending.item.title} becomes public in E-Hub while its storefront is active. The seller is told.`
					: `${pending.item.title} stays hidden. The seller sees your reason and can send it again.`) : undefined}
				confirmLabel={pending?.decision === 'approve' ? 'Approve and publish' : 'Reject'}
				tone={pending?.decision === 'approve' ? 'positive' : 'danger'}
				busy={busy}
				confirmDisabled={pending?.decision === 'reject' && reason.trim().length < REASON_MIN_LENGTH}
				onConfirm={() => void handleDecide()}
				onClose={() => { if (!busy) setPending(null); }}
			>
				{pending?.decision === 'reject' ? (
					<AdminReasonField label="Reason the seller will see (required)" value={reason} onChangeText={(next) => { setReason(next); if (decisionError) setDecisionError(null); }} maxLength={1000} editable={!busy} error={decisionError} />
				) : decisionError ? <AdminState kind="inlineError" message={decisionError} /> : null}
			</AdminDialog>
		</AdminScreen>
	);
}
