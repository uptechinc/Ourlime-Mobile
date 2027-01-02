import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Text, View } from 'react-native';
import { toast } from 'sonner-native';
import AdminButton from '@/components/admin/AdminButton';
import AdminDialog from '@/components/admin/AdminDialog';
import AdminReviewCard, { AdminReasonField } from '@/components/admin/AdminReviewCard';
import AdminScreen, { type AdminScreenState } from '@/components/admin/AdminScreen';
import AdminState from '@/components/admin/AdminState';
import { space, type, type AdminToneName } from '@/lib/admin/adminTokens';
import type { AdminOverflowItem } from '@/lib/admin/adminTypes';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { adminEHubService } from '@/lib/services/AdminEHubService';
import type { EHubAdminCredential, EHubAdminCredentialDecision } from '@/lib/types/ehubSeller';

type Decision = EHubAdminCredentialDecision['decision'];

const REASON_MIN_LENGTH = 5;
const REASON_MAX_LENGTH = 1000;
const DECISION_COPY: { readonly [decision in Decision]: { title: string; body: string; confirm: string; tone: 'positive' | 'danger' } } = {
	approve: { title: 'Approve this document?', body: 'The storefront will show that Ourlime checked it on today’s date, with what was checked. It is not an endorsement.', confirm: 'Approve', tone: 'positive' },
	reject: { title: 'Reject this document?', body: 'The owner sees your reason and can appeal once.', confirm: 'Reject', tone: 'danger' },
	accept_appeal: { title: 'Accept the appeal?', body: 'The document is approved and the storefront shows that Ourlime checked it today.', confirm: 'Accept appeal', tone: 'positive' },
	uphold: { title: 'Keep the rejection?', body: 'The document stays rejected. They cannot appeal it again.', confirm: 'Keep rejection', tone: 'danger' },
};

const formatDay = (value: string | null): string => (value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/** Business documents (registration, licence, insurance) waiting for a check, and appeals against a rejection. */
export default function AdminEHubCredentialsWorkspace() {
	const { colors } = useAppTheme();
	const [items, setItems] = useState<EHubAdminCredential[]>([]);
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [error, setError] = useState('');
	const [openingId, setOpeningId] = useState('');
	const [pending, setPending] = useState<{ item: EHubAdminCredential; decision: Decision } | null>(null);
	const [reason, setReason] = useState('');
	const [decisionError, setDecisionError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const requestRef = useRef(0);

	const load = useCallback(async (mode: 'initial' | 'refresh'): Promise<void> => {
		const requestId = ++requestRef.current;
		if (mode === 'refresh') setRefreshing(true); else setLoading(true);
		setError('');
		try {
			const credentials = await adminEHubService.listCredentials();
			if (requestRef.current === requestId) setItems(credentials);
		} catch (loadError: unknown) {
			console.error('[AdminEHubCredentialsWorkspace.load] Error:', loadError instanceof Error ? loadError.message : loadError);
			if (requestRef.current === requestId) setError(loadError instanceof Error ? loadError.message : 'The documents could not be loaded.');
		} finally {
			if (requestRef.current === requestId) { setLoading(false); setRefreshing(false); }
		}
	}, []);

	useEffect(() => { void load('initial'); }, [load]);

	const handleOpenEvidence = async (item: EHubAdminCredential): Promise<void> => {
		if (openingId) return;
		setOpeningId(item.id);
		try {
			await Linking.openURL(await adminEHubService.getCredentialEvidenceUrl(item.id));
		} catch (openError: unknown) {
			console.error('[AdminEHubCredentialsWorkspace.handleOpenEvidence] Error:', openError instanceof Error ? openError.message : openError);
			toast.error(openError instanceof Error && openError.message ? openError.message : 'The document could not be opened.');
		} finally {
			setOpeningId('');
		}
	};

	const openDecision = (item: EHubAdminCredential, decision: Decision): void => {
		setReason('');
		setDecisionError(null);
		setPending({ item, decision });
	};

	const reasonMissing = reason.trim().length > REASON_MAX_LENGTH || (pending?.decision === 'reject' && reason.trim().length < REASON_MIN_LENGTH);
	const handleDecide = async (): Promise<void> => {
		if (!pending || busy || reasonMissing) return;
		setBusy(true);
		setDecisionError(null);
		try {
			const decided = await adminEHubService.decideCredential({ credentialId: pending.item.id, decision: pending.decision, ...(reason.trim() ? { reason: reason.trim() } : {}) });
			setItems((current) => current.filter((item) => item.id !== decided.id));
			toast.success(decided.status === 'approved' ? 'Document approved.' : 'Document rejected. The owner is told.');
			setPending(null);
		} catch (decideError: unknown) {
			console.error('[AdminEHubCredentialsWorkspace.handleDecide] Error:', decideError instanceof Error ? decideError.message : decideError);
			setDecisionError(decideError instanceof Error ? decideError.message : 'The decision could not be saved.');
		} finally {
			setBusy(false);
		}
	};

	const state: AdminScreenState = loading && !items.length ? { kind: 'loading', variant: 'list' }
		: error && !items.length ? { kind: 'error', message: error }
			: !items.length ? { kind: 'empty', title: 'No documents waiting', description: 'Business documents and appeals appear here when owners send them.', icon: 'file-text' }
				: { kind: 'ready' };
	const copy = pending ? DECISION_COPY[pending.decision] : null;

	return (
		<AdminScreen title="E-Hub business checks" subtitle="Documents businesses sent for checking" state={state} refreshing={refreshing} onRefresh={() => load('refresh')}>
			<View style={{ gap: space.md }}>
				{error && items.length ? <AdminState kind="inlineError" message={error} onRetry={() => void load('refresh')} /> : null}
				{items.map((item) => {
					const isAppeal = item.status === 'appealed';
					const status: { label: string; tone: AdminToneName } = isAppeal ? { label: 'Appeal', tone: 'danger' } : { label: 'Waiting', tone: 'pending' };
					const rejectAction: AdminOverflowItem = isAppeal
						? { key: 'uphold', label: 'Keep the rejection…', icon: 'x', tone: 'danger', onPress: () => openDecision(item, 'uphold') }
						: { key: 'reject', label: 'Reject…', icon: 'x', tone: 'danger', onPress: () => openDecision(item, 'reject') };
					return (
						<AdminReviewCard
							key={item.id}
							title={item.businessName || 'Business'}
							subtitle={`${item.typeLabel} · ${item.ownerName}`}
							meta={`Sent ${formatDay(item.submittedAt)}`}
							status={status}
							leading={{ kind: 'icon', name: 'file-text', tone: status.tone }}
							details={[
								{ label: 'Issued by', value: item.issuer },
								{ label: 'Reference number', value: item.referenceNumber },
								{ label: 'Issued', value: formatDay(item.issuedOn) },
								{ label: 'Expires', value: formatDay(item.expiresOn) || 'No expiry date given' },
								{ label: 'Why it was rejected', value: isAppeal ? item.rejectionReason ?? '' : '' },
								{ label: 'The owner’s appeal', value: isAppeal ? item.appeal?.message ?? '' : '' },
							]}
							inlineAction={isAppeal
								? { key: 'accept', label: 'Accept appeal', icon: 'check', tone: 'positive', onPress: () => openDecision(item, 'accept_appeal') }
								: { key: 'approve', label: 'Approve', icon: 'check', tone: 'positive', onPress: () => openDecision(item, 'approve') }}
							overflowActions={[rejectAction]}
						>
							{item.evidenceDeletedAt ? (
								<Text style={[type.meta, { color: colors.mutedText }]}>The file was deleted on {formatDay(item.evidenceDeletedAt)} after its storage period.</Text>
							) : (
								<AdminButton label={openingId === item.id ? 'Opening…' : 'Open document'} icon="external-link" busy={openingId === item.id} disabled={Boolean(openingId)} accessibilityLabel={`Open document ${item.evidenceName}`} onPress={() => void handleOpenEvidence(item)} style={{ alignSelf: 'flex-start' }} />
							)}
						</AdminReviewCard>
					);
				})}
			</View>
			<AdminDialog
				visible={Boolean(pending)}
				title={copy?.title ?? ''}
				description={copy?.body}
				confirmLabel={copy?.confirm}
				tone={copy?.tone ?? 'positive'}
				busy={busy}
				confirmDisabled={reasonMissing}
				onConfirm={() => void handleDecide()}
				onClose={() => { if (!busy) setPending(null); }}
			>
				<AdminReasonField
					label={pending?.decision === 'reject' ? 'Reason the owner will see (required)' : 'Note for the owner (optional)'}
					value={reason}
					onChangeText={(next) => { setReason(next); setDecisionError(null); }}
					maxLength={REASON_MAX_LENGTH}
					editable={!busy}
					error={decisionError}
				/>
			</AdminDialog>
		</AdminScreen>
	);
}
