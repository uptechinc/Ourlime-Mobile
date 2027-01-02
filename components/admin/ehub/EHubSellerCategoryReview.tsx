import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { toast } from 'sonner-native';
import AdminButton from '@/components/admin/AdminButton';
import AdminDialog from '@/components/admin/AdminDialog';
import AdminReviewCard, { AdminReasonField } from '@/components/admin/AdminReviewCard';
import AdminState from '@/components/admin/AdminState';
import AdminToolbar from '@/components/admin/AdminToolbar';
import { ADMIN_MIN_TOUCH, radius, space, type, type AdminToneName } from '@/lib/admin/adminTokens';
import type { AdminOverflowItem } from '@/lib/admin/adminTypes';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { adminEHubService } from '@/lib/services/AdminEHubService';
import type { EHubSellerCategoryReviewItem, EHubSellerCategoryStatus } from '@/lib/types/ehubDiscovery';

const LABEL_MAX_LENGTH = 60;
const NOTE_MAX_LENGTH = 300;
const STATUS_LABELS: { readonly [status in EHubSellerCategoryStatus]: string } = { pending: 'Waiting', approved: 'Approved', rejected: 'Rejected' };
const STATUS_TONES: { readonly [status in EHubSellerCategoryStatus]: AdminToneName } = { pending: 'pending', approved: 'positive', rejected: 'danger' };
const DECISION_COPY: { readonly [decision in EHubSellerCategoryStatus]: { title: string; body: string; confirm: string; done: string; tone: 'positive' | 'pending' | 'danger' } } = {
	approved: { title: 'Approve this category?', body: 'Members can pick this name in the category filters. You can change capitals and punctuation, but not the words.', confirm: 'Approve', done: 'Approved. It shows in the filters within a few minutes.', tone: 'positive' },
	rejected: { title: 'Reject this category?', body: 'The name does not show in the category filters. Listings that use it are not changed.', confirm: 'Reject', done: 'Category rejected.', tone: 'danger' },
	pending: { title: 'Return this category to review?', body: 'The name does not show in the category filters until it is reviewed again.', confirm: 'Return to review', done: 'Returned to review.', tone: 'pending' },
};
const countOf = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

/** Category names sellers typed themselves. Only approved names show in the public filters. */
export default function EHubSellerCategoryReview() {
	const { colors } = useAppTheme();
	const [status, setStatus] = useState<EHubSellerCategoryStatus>('pending');
	const [items, setItems] = useState<EHubSellerCategoryReviewItem[]>([]);
	const [cursor, setCursor] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState('');
	const [pending, setPending] = useState<{ item: EHubSellerCategoryReviewItem; decision: EHubSellerCategoryStatus } | null>(null);
	const [label, setLabel] = useState('');
	const [note, setNote] = useState('');
	const [decisionError, setDecisionError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const requestRef = useRef(0);

	const load = useCallback(async (after: string | null): Promise<void> => {
		const requestId = ++requestRef.current;
		setLoading(true);
		setError('');
		try {
			const page = await adminEHubService.listSellerCategories(status, after);
			if (requestRef.current !== requestId) return;
			setItems((current) => (after ? [...current, ...page.items] : page.items));
			setCursor(page.nextCursor);
		} catch (loadError: unknown) {
			console.error('[EHubSellerCategoryReview.load] Error:', loadError instanceof Error ? loadError.message : loadError);
			if (requestRef.current === requestId) setError(loadError instanceof Error ? loadError.message : 'The categories could not be loaded.');
		} finally {
			if (requestRef.current === requestId) setLoading(false);
		}
	}, [status]);

	useEffect(() => {
		setItems([]);
		setCursor(null);
		void load(null);
	}, [load]);

	const openDecision = (item: EHubSellerCategoryReviewItem, decision: EHubSellerCategoryStatus): void => {
		setLabel(item.label ?? item.sellerLabel);
		setNote(item.note ?? '');
		setDecisionError(null);
		setPending({ item, decision });
	};
	const labelMissing = pending?.decision === 'approved' && label.trim().length < 2;
	const noteTooLong = note.trim().length > NOTE_MAX_LENGTH;
	const handleDecide = async (): Promise<void> => {
		if (!pending || busy || labelMissing || noteTooLong) return;
		setBusy(true);
		setDecisionError(null);
		try {
			const saved = await adminEHubService.reviewSellerCategory({ key: pending.item.key, decision: pending.decision, label: label.trim(), note: note.trim() });
			// A corrected name of an approved category stays in this list.
			setItems((current) => (saved.status === status ? current.map((item) => (item.key === saved.key ? saved : item)) : current.filter((item) => item.key !== pending.item.key)));
			toast.success(DECISION_COPY[pending.decision].done);
			setPending(null);
		} catch (decideError: unknown) {
			console.error('[EHubSellerCategoryReview.handleDecide] Error:', decideError instanceof Error ? decideError.message : decideError);
			setDecisionError(decideError instanceof Error ? decideError.message : 'The decision could not be saved.');
		} finally {
			setBusy(false);
		}
	};

	const actionsFor = (item: EHubSellerCategoryReviewItem): AdminOverflowItem[] => [
		...(item.status !== 'rejected' ? [{ key: 'reject', label: 'Reject…', icon: 'x' as const, tone: 'danger' as const, onPress: () => openDecision(item, 'rejected') }] : []),
		...(item.status !== 'pending' ? [{ key: 'pending', label: 'Return to review…', icon: 'rotate-ccw' as const, onPress: () => openDecision(item, 'pending') }] : []),
	];
	const copy = pending ? DECISION_COPY[pending.decision] : null;

	return (
		<View style={{ gap: space.md }}>
			<Text style={[type.body, { color: colors.secondaryText }]}>Names sellers typed for their listings and storefronts. Members see a name in the filters only once it is approved.</Text>
			<AdminToolbar
				segments={{
					value: status,
					options: (Object.keys(STATUS_LABELS) as EHubSellerCategoryStatus[]).map((option) => ({ value: option, label: STATUS_LABELS[option] })),
					onChange: (next) => setStatus(next as EHubSellerCategoryStatus),
				}}
			/>
			{error ? <AdminState kind="inlineError" message={error} onRetry={() => void load(null)} /> : null}
			{loading && !items.length ? <AdminState kind="loading" variant="list" /> : null}
			{!loading && !error && !items.length ? (
				<AdminState kind="empty" icon="tag" title={status === 'pending' ? 'No categories waiting' : `No ${STATUS_LABELS[status].toLowerCase()} categories`} description={cursor ? 'There may be more further down the list.' : undefined} />
			) : null}
			{items.map((item) => (
				<AdminReviewCard
					key={item.key}
					title={item.label ?? item.sellerLabel}
					subtitle={item.label && item.label !== item.sellerLabel ? `Seller wrote: ${item.sellerLabel}` : undefined}
					meta={`${countOf(item.listingCount, 'listing', 'listings')} · ${countOf(item.storefrontCount, 'storefront', 'storefronts')}`}
					status={{ label: STATUS_LABELS[item.status], tone: STATUS_TONES[item.status] }}
					details={[
						{ label: 'Note', value: item.note ?? '' },
						{ label: 'Reviewed', value: item.reviewedAt ? new Date(item.reviewedAt).toLocaleDateString() : '' },
					]}
					inlineAction={item.status !== 'approved' ? { key: 'approve', label: 'Approve', icon: 'check', tone: 'positive', onPress: () => openDecision(item, 'approved') } : { key: 'edit', label: 'Edit label', icon: 'edit-2', onPress: () => openDecision(item, 'approved') }}
					overflowActions={actionsFor(item)}
				/>
			))}
			{cursor ? <AdminButton label={loading ? 'Loading…' : 'Load more'} icon="chevron-down" busy={loading} fullWidth onPress={() => void load(cursor)} /> : null}

			<AdminDialog
				visible={Boolean(pending)}
				title={copy?.title ?? ''}
				description={copy?.body}
				confirmLabel={copy?.confirm}
				tone={copy?.tone ?? 'positive'}
				busy={busy}
				confirmDisabled={labelMissing || noteTooLong}
				onConfirm={() => void handleDecide()}
				onClose={() => { if (!busy) setPending(null); }}
			>
				<View style={{ gap: space.lg }}>
					{pending?.decision === 'approved' ? (
						<View style={{ gap: space.xs }}>
							<Text style={[type.label, { color: colors.secondaryText }]}>Public name</Text>
							<TextInput
								value={label}
								onChangeText={(next) => { setLabel(next); setDecisionError(null); }}
								editable={!busy}
								maxLength={LABEL_MAX_LENGTH}
								accessibilityLabel="Public name"
								style={[type.body, { minHeight: ADMIN_MIN_TOUCH, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text }]}
							/>
						</View>
					) : null}
					<AdminReasonField label="Note for other administrators (optional)" value={note} onChangeText={(next) => { setNote(next); setDecisionError(null); }} maxLength={NOTE_MAX_LENGTH} editable={!busy} error={decisionError} minHeight={72} />
				</View>
			</AdminDialog>
		</View>
	);
}
