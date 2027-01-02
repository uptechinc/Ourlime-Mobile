import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { toast } from 'sonner-native';
import AdminDialog from '@/components/admin/AdminDialog';
import AdminReviewCard, { AdminReasonField } from '@/components/admin/AdminReviewCard';
import AdminScreen, { type AdminScreenState } from '@/components/admin/AdminScreen';
import AdminState from '@/components/admin/AdminState';
import AdminToolbar from '@/components/admin/AdminToolbar';
import { space, type AdminToneName } from '@/lib/admin/adminTokens';
import { matchesQuery } from '@/lib/helpers/listSort';
import { adminRatingModerationService } from '@/lib/services/AdminRatingModerationService';
import { RATING_LIMITS, type AdminRatingAppeal, type RatingAppealStatus } from '@/lib/types/ratings';

type StatusFilter = 'open' | 'all';
type Decision = 'uphold' | 'restore';

const STATUS_PILLS: { readonly [status in RatingAppealStatus]: { label: string; tone: AdminToneName } } = {
	open: { label: 'Open', tone: 'pending' },
	upheld: { label: 'Kept hidden', tone: 'danger' },
	restored: { label: 'Visible again', tone: 'positive' },
};
const formatDate = (value: string | null): string => (value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const subjectOf = (appeal: AdminRatingAppeal): string => (appeal.subject === 'reply' ? 'Seller reply' : appeal.kind === 'service' ? 'Service rating' : 'Product review');

/** Appeals against hidden E-Hub ratings and hidden seller replies. */
export default function AdminRatingAppealsWorkspace() {
	const router = useRouter();
	const [status, setStatus] = useState<StatusFilter>('open');
	const [appeals, setAppeals] = useState<AdminRatingAppeal[]>([]);
	const [search, setSearch] = useState('');
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [error, setError] = useState('');
	const [pending, setPending] = useState<{ appeal: AdminRatingAppeal; decision: Decision } | null>(null);
	const [note, setNote] = useState('');
	const [decisionError, setDecisionError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const requestRef = useRef(0);

	const load = useCallback(async (isRefresh = false): Promise<void> => {
		const requestId = ++requestRef.current;
		if (isRefresh) setRefreshing(true); else setLoading(true);
		setError('');
		try {
			const response = await adminRatingModerationService.listAppeals({ status, limit: RATING_LIMITS.listPageSizeMax });
			if (requestRef.current === requestId) setAppeals(response.appeals);
		} catch (loadError: unknown) {
			if (requestRef.current === requestId) setError(loadError instanceof Error ? loadError.message : 'Appeals could not be loaded.');
		} finally {
			if (requestRef.current === requestId) { setLoading(false); setRefreshing(false); }
		}
	}, [status]);
	useEffect(() => {
		setAppeals([]);
		void load();
	}, [load]);

	const visible = useMemo(() => appeals.filter((appeal) => matchesQuery(search, appeal.appellantName, appeal.message, appeal.hiddenText, appeal.moderationReason ?? '', appeal.targetId)), [appeals, search]);
	const openDecision = (appeal: AdminRatingAppeal, decision: Decision): void => {
		setNote('');
		setDecisionError(null);
		setPending({ appeal, decision });
	};
	const noteTooLong = note.trim().length > RATING_LIMITS.moderationReason;
	const handleDecide = async (): Promise<void> => {
		if (!pending || busy || noteTooLong) return;
		setBusy(true);
		setDecisionError(null);
		try {
			const { appeal } = await adminRatingModerationService.resolveAppeal({ appealId: pending.appeal.id, decision: pending.decision, ...(note.trim() ? { note: note.trim() } : {}) });
			setAppeals((current) => (status === 'open' ? current.filter((item) => item.id !== appeal.id) : current.map((item) => (item.id === appeal.id ? appeal : item))));
			toast.success(appeal.status === 'restored' ? `Visible again. ${appeal.appellantName} was told.` : `Kept hidden. ${appeal.appellantName} was told.`);
			setPending(null);
		} catch (decideError: unknown) {
			setDecisionError(decideError instanceof Error ? decideError.message : 'The appeal could not be resolved.');
		} finally {
			setBusy(false);
		}
	};

	const state: AdminScreenState = loading && !appeals.length ? { kind: 'loading', variant: 'list' }
		: error && !appeals.length ? { kind: 'error', message: error }
			: !visible.length ? (appeals.length
				? { kind: 'empty', title: 'No appeals match', filtered: true, onClearFilters: () => setSearch('') }
				: { kind: 'empty', icon: 'check-circle', title: status === 'open' ? 'No open appeals' : 'No appeals yet', description: 'Members can appeal a hidden rating or seller reply once.' })
				: { kind: 'ready' };
	const isRestore = pending?.decision === 'restore';
	const pendingSubject = pending?.appeal.subject === 'reply' ? 'seller reply' : 'rating';

	return (
		<AdminScreen
			title="Rating appeals"
			subtitle="Hidden ratings and seller replies"
			backFallback="/admin/moderation"
			state={state}
			refreshing={refreshing}
			onRefresh={() => load(true)}
			toolbar={(
				<AdminToolbar
					segments={{ value: status, options: [{ value: 'open', label: 'Open' }, { value: 'all', label: 'All' }], onChange: (next) => setStatus(next === 'all' ? 'all' : 'open') }}
					search={{ value: search, placeholder: 'Search member, appeal or hidden text', onChange: setSearch }}
					resultSummary={appeals.length ? `${visible.length} of ${appeals.length} appeals` : undefined}
				/>
			)}
		>
			<View style={{ gap: space.md }}>
				{error ? <AdminState kind="inlineError" message={error} onRetry={() => void load(true)} /> : null}
				{visible.map((appeal) => (
					<AdminReviewCard
						key={appeal.id}
						title={appeal.appellantName}
						subtitle={subjectOf(appeal)}
						meta={`Appealed ${formatDate(appeal.createdAt)}`}
						status={STATUS_PILLS[appeal.status]}
						leading={{ kind: 'avatar', name: appeal.appellantName, userId: appeal.appellantId }}
						details={[
							{ label: 'Hidden text', value: appeal.hiddenText || 'No text.' },
							{ label: `Why it was hidden${appeal.hiddenAt ? ` · ${formatDate(appeal.hiddenAt)}` : ''}`, value: appeal.moderationReason || 'No reason recorded.' },
							{ label: 'Appeal', value: appeal.message },
							{ label: `Decided ${formatDate(appeal.resolvedAt)}`, value: appeal.status === 'open' ? '' : appeal.resolutionNote || 'No note.' },
						]}
						inlineAction={appeal.status === 'open' ? { key: 'restore', label: 'Show again', icon: 'rotate-ccw', tone: 'positive', onPress: () => openDecision(appeal, 'restore') } : undefined}
						overflowActions={[
							...(appeal.status === 'open' ? [{ key: 'uphold', label: 'Keep hidden…', icon: 'shield' as const, tone: 'danger' as const, onPress: () => openDecision(appeal, 'uphold') }] : []),
							{
								key: 'target',
								label: appeal.kind === 'service' ? 'Open provider page' : 'Open product page',
								icon: 'external-link',
								onPress: () => (appeal.kind === 'service'
									? router.push({ pathname: '/ehub/providers/[providerId]', params: { providerId: appeal.targetId } })
									: router.push({ pathname: '/ehub/products/[productId]', params: { productId: appeal.targetId } })),
							},
						]}
					/>
				))}
			</View>
			<AdminDialog
				visible={Boolean(pending)}
				title={isRestore ? 'Show it again?' : 'Keep it hidden?'}
				description={pending ? (isRestore
					? `Members see the ${pendingSubject} again${pending.appeal.subject === 'review' ? ' and it counts in the average' : ''}. ${pending.appeal.appellantName} is told.`
					: `The ${pendingSubject} stays hidden. ${pending.appeal.appellantName} is told and cannot appeal it again.`) : undefined}
				confirmLabel={isRestore ? 'Show again' : 'Keep hidden'}
				tone={isRestore ? 'positive' : 'danger'}
				busy={busy}
				confirmDisabled={noteTooLong}
				onConfirm={() => void handleDecide()}
				onClose={() => { if (!busy) setPending(null); }}
			>
				<AdminReasonField label="Note to the member (optional)" value={note} onChangeText={(next) => { setNote(next); setDecisionError(null); }} maxLength={RATING_LIMITS.moderationReason} editable={!busy} error={decisionError} />
			</AdminDialog>
		</AdminScreen>
	);
}
