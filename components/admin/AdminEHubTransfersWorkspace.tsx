import { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { toast } from 'sonner-native';
import AdminDialog from '@/components/admin/AdminDialog';
import AdminReviewCard, { AdminReasonField } from '@/components/admin/AdminReviewCard';
import AdminScreen, { type AdminScreenState } from '@/components/admin/AdminScreen';
import AdminState from '@/components/admin/AdminState';
import { space } from '@/lib/admin/adminTokens';
import { adminEHubService } from '@/lib/services/AdminEHubService';
import type { EHubAdminTransfer } from '@/lib/types/ehubSeller';

const NOTE_MIN_LENGTH = 5;
const NOTE_MAX_LENGTH = 1000;
const formatMoment = (value: string | null): string => (value ? new Date(value).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

/** Storefront transfers both members agreed to. Approving moves the business at once, so problems block it. */
export default function AdminEHubTransfersWorkspace() {
	const [items, setItems] = useState<EHubAdminTransfer[]>([]);
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [error, setError] = useState('');
	const [pending, setPending] = useState<{ item: EHubAdminTransfer; decision: 'approve' | 'reject' } | null>(null);
	const [note, setNote] = useState('');
	const [decisionError, setDecisionError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const requestRef = useRef(0);

	const load = useCallback(async (mode: 'initial' | 'refresh'): Promise<void> => {
		const requestId = ++requestRef.current;
		if (mode === 'refresh') setRefreshing(true); else setLoading(true);
		setError('');
		try {
			const transfers = await adminEHubService.listTransfers();
			if (requestRef.current === requestId) setItems(transfers);
		} catch (loadError: unknown) {
			console.error('[AdminEHubTransfersWorkspace.load] Error:', loadError instanceof Error ? loadError.message : loadError);
			if (requestRef.current === requestId) setError(loadError instanceof Error ? loadError.message : 'The transfers could not be loaded.');
		} finally {
			if (requestRef.current === requestId) { setLoading(false); setRefreshing(false); }
		}
	}, []);

	useEffect(() => { void load('initial'); }, [load]);

	const openDecision = (item: EHubAdminTransfer, decision: 'approve' | 'reject'): void => {
		setNote('');
		setDecisionError(null);
		setPending({ item, decision });
	};

	const noteMissing = pending?.decision === 'reject' && (note.trim().length < NOTE_MIN_LENGTH || note.trim().length > NOTE_MAX_LENGTH);
	const handleDecide = async (): Promise<void> => {
		if (!pending || busy || noteMissing) return;
		setBusy(true);
		setDecisionError(null);
		try {
			await adminEHubService.decideTransfer({ transferId: pending.item.id, decision: pending.decision, ...(note.trim() ? { note: note.trim() } : {}) });
			setItems((current) => current.filter((item) => item.id !== pending.item.id));
			toast.success(pending.decision === 'approve' ? `${pending.item.businessName} now belongs to ${pending.item.toName}.` : 'Transfer rejected. Both members see your note.');
			setPending(null);
		} catch (decideError: unknown) {
			console.error('[AdminEHubTransfersWorkspace.handleDecide] Error:', decideError instanceof Error ? decideError.message : decideError);
			setDecisionError(decideError instanceof Error ? decideError.message : 'The decision could not be saved.');
		} finally {
			setBusy(false);
		}
	};

	const state: AdminScreenState = loading && !items.length ? { kind: 'loading', variant: 'list' }
		: error && !items.length ? { kind: 'error', message: error }
			: !items.length ? { kind: 'empty', title: 'No transfers waiting', description: 'A transfer appears here once the new owner accepts it.', icon: 'repeat' }
				: { kind: 'ready' };
	const isApprove = pending?.decision === 'approve';

	return (
		<AdminScreen title="Storefront transfers" subtitle="Businesses moving to another member" state={state} refreshing={refreshing} onRefresh={() => load('refresh')}>
			<View style={{ gap: space.md }}>
				{error && items.length ? <AdminState kind="inlineError" message={error} onRetry={() => void load('refresh')} /> : null}
				{items.map((item) => {
					const isBlocked = item.blockers.length > 0;
					return (
						<AdminReviewCard
							key={item.id}
							title={item.businessName}
							subtitle={`${item.fromName} to ${item.toName}${item.toUserName ? ` (@${item.toUserName})` : ''}`}
							meta={`Started ${formatMoment(item.createdAt)}`}
							status={isBlocked ? { label: 'Cannot be approved yet', tone: 'danger' } : { label: 'Waiting', tone: 'pending' }}
							leading={{ kind: 'icon', name: 'repeat', tone: isBlocked ? 'danger' : 'pending' }}
							details={[
								{ label: 'Storefronts', value: item.storeNames.join(', ') },
								{ label: 'Moves into', value: item.targetBusinessName ?? 'A new business of the new owner' },
								{ label: 'Accepted by the new owner', value: formatMoment(item.recipientAcceptedAt) },
								{ label: 'Ends on its own', value: formatMoment(item.expiresAt) },
								{ label: 'What must be fixed first', value: item.blockers.map((blocker) => `• ${blocker}`).join('\n') },
							]}
							inlineAction={isBlocked ? undefined : { key: 'approve', label: 'Approve', icon: 'check', tone: 'positive', onPress: () => openDecision(item, 'approve') }}
							overflowActions={[{ key: 'reject', label: 'Reject…', icon: 'x', tone: 'danger', onPress: () => openDecision(item, 'reject') }]}
						/>
					);
				})}
			</View>
			<AdminDialog
				visible={Boolean(pending)}
				title={isApprove ? 'Approve this transfer?' : 'Reject this transfer?'}
				description={pending ? (isApprove
					? `${pending.item.businessName}, its storefronts and listings move to ${pending.item.toName} now. Managers lose access, and the business contact email and phone are cleared. This cannot be undone here.`
					: 'Nothing moves. Both members see your note.') : undefined}
				confirmLabel={isApprove ? 'Approve and move' : 'Reject'}
				tone={isApprove ? 'positive' : 'danger'}
				busy={busy}
				confirmDisabled={noteMissing}
				onConfirm={() => void handleDecide()}
				onClose={() => { if (!busy) setPending(null); }}
			>
				{isApprove ? (decisionError ? <AdminState kind="inlineError" message={decisionError} /> : null) : (
					<AdminReasonField label="Note both members will see (required)" value={note} onChangeText={(next) => { setNote(next); setDecisionError(null); }} maxLength={NOTE_MAX_LENGTH} editable={!busy} error={decisionError} />
				)}
			</AdminDialog>
		</AdminScreen>
	);
}
