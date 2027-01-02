import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { toast } from 'sonner-native';
import AdminButton from '@/components/admin/AdminButton';
import AdminDialog from '@/components/admin/AdminDialog';
import AdminReviewCard, { AdminChoiceList } from '@/components/admin/AdminReviewCard';
import AdminScreen, { type AdminScreenState } from '@/components/admin/AdminScreen';
import AdminState from '@/components/admin/AdminState';
import AdminToolbar from '@/components/admin/AdminToolbar';
import { space, type, type AdminToneName } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useEHubFeatures } from '@/lib/hooks/ehub/useEHubFeatures';
import { formatQuoteDate, getEHubQuoteErrorMessage } from '@/lib/hooks/ehub/useEHubQuotes';
import { eHubQuoteClientService } from '@/lib/services/EHubQuoteClientService';
import {
	EHUB_APPOINTMENT_RESOLUTION_OUTCOMES, type EHubAdminAppointmentResolution, type EHubAppointmentOutcome, type EHubAppointmentResolutionOutcome,
	type EHubAppointmentResolutionStatus,
} from '@/lib/types/ehubQuotes';
import { formatEHubAppointment } from '@/lib/utils/eHubAppointmentDisplay';

const DECISIONS: { readonly [outcome in EHubAppointmentResolutionOutcome]: { label: string; detail: string; tone: AdminToneName } } = {
	completed: { label: 'Completed', detail: 'The appointment took place.', tone: 'positive' },
	missed_by_buyer: { label: 'Missed by the customer', detail: 'The customer missed the appointment.', tone: 'danger' },
	missed_by_provider: { label: 'Missed by the provider', detail: 'The provider missed the appointment.', tone: 'danger' },
	no_fault: { label: 'Nobody at fault', detail: 'The appointment did not happen and nobody is at fault.', tone: 'neutral' },
};
const outcomeLabel = (outcome: EHubAppointmentOutcome | null): string => (outcome === 'completed' ? 'said it was completed' : outcome === 'missed' ? 'said it was missed' : 'recorded nothing');

/** Appointments whose two sides disagree. A decision is private to them and moves no money. */
export default function AdminAppointmentResolutionsWorkspace() {
	const { colors } = useAppTheme();
	const { features, ready } = useEHubFeatures();
	const isOn = features.missedAppointmentResolution;
	const [status, setStatus] = useState<EHubAppointmentResolutionStatus>('open');
	const [items, setItems] = useState<EHubAdminAppointmentResolution[]>([]);
	const [cursor, setCursor] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [error, setError] = useState('');
	const [pending, setPending] = useState<EHubAdminAppointmentResolution | null>(null);
	const [outcome, setOutcome] = useState<EHubAppointmentResolutionOutcome | null>(null);
	const [decisionError, setDecisionError] = useState('');
	const [busy, setBusy] = useState(false);
	const requestRef = useRef(0);

	const load = useCallback(async (after?: string, isRefresh = false): Promise<void> => {
		const requestId = ++requestRef.current;
		if (isRefresh) setRefreshing(true); else setLoading(true);
		setError('');
		try {
			const page = await eHubQuoteClientService.getAppointmentResolutions(status, after);
			if (requestRef.current !== requestId) return;
			setItems((current) => (after ? [...current, ...page.items.filter((item) => !current.some((known) => known.quoteId === item.quoteId))] : page.items));
			setCursor(page.cursor);
		} catch (loadError: unknown) {
			console.error('[AdminAppointmentResolutionsWorkspace.load] Error:', loadError instanceof Error ? loadError.message : loadError);
			if (requestRef.current === requestId) setError(getEHubQuoteErrorMessage(loadError));
		} finally {
			if (requestRef.current === requestId) { setLoading(false); setRefreshing(false); }
		}
	}, [status]);
	useEffect(() => {
		if (!isOn) return;
		setItems([]);
		setCursor(null);
		void load();
	}, [isOn, load]);

	const handleDecide = async (): Promise<void> => {
		if (!pending || !outcome || busy) return;
		setBusy(true);
		setDecisionError('');
		try {
			await eHubQuoteClientService.decideAppointmentResolution(pending.quoteId, outcome);
			setItems((current) => current.filter((item) => item.quoteId !== pending.quoteId));
			toast.success(`Recorded: ${DECISIONS[outcome].label.toLowerCase()}. Both were told.`);
			setPending(null);
		} catch (decideError: unknown) {
			console.error('[AdminAppointmentResolutionsWorkspace.handleDecide] Error:', decideError instanceof Error ? decideError.message : decideError);
			setDecisionError(getEHubQuoteErrorMessage(decideError));
		} finally {
			setBusy(false);
		}
	};

	const state: AdminScreenState = !ready ? { kind: 'loading', variant: 'list' }
		: !isOn ? { kind: 'empty', icon: 'slash', title: 'This is turned off', description: 'Decisions on missed appointments are switched off on the server.' }
			: loading && !items.length ? { kind: 'loading', variant: 'list' }
				: error && !items.length ? { kind: 'error', message: error }
					: !items.length ? { kind: 'empty', icon: 'calendar', title: status === 'open' ? 'No appointments waiting' : 'No decisions yet' }
						: { kind: 'ready' };

	return (
		<AdminScreen
			title="Missed appointments"
			subtitle="Decide what happened"
			backFallback="/admin/moderation"
			state={state}
			refreshing={refreshing}
			onRefresh={isOn ? () => load(undefined, true) : undefined}
			toolbar={isOn ? (
				<AdminToolbar segments={{ value: status, options: [{ value: 'open', label: 'Open' }, { value: 'resolved', label: 'Decided' }], onChange: (next) => setStatus(next === 'resolved' ? 'resolved' : 'open') }} />
			) : undefined}
		>
			<View style={{ gap: space.md }}>
				<Text style={[type.body, { color: colors.secondaryText }]}>A customer or provider can ask for a decision within 14 days. There are no payments, penalties or account changes.</Text>
				{error ? <AdminState kind="inlineError" message={error} onRetry={() => void load(undefined, true)} /> : null}
				{items.map((item) => (
					<AdminReviewCard
						key={item.quoteId}
						title={item.providerName}
						subtitle={item.category}
						meta={`Asked by the ${item.openedBy === 'buyer' ? 'customer' : 'provider'} on ${formatQuoteDate(item.openedAt)}`}
						status={item.outcome ? { label: DECISIONS[item.outcome].label, tone: DECISIONS[item.outcome].tone } : { label: 'Open', tone: 'pending' }}
						leading={{ kind: 'icon', name: 'calendar', tone: item.status === 'open' ? 'pending' : 'neutral' }}
						details={[
							{ label: 'Appointment', value: formatEHubAppointment(item.appointment.startsAt, item.appointment.duration) },
							{ label: `The customer ${outcomeLabel(item.outcomes.buyer)}`, value: item.statements.buyer?.text ?? 'No statement.' },
							{ label: `The provider ${outcomeLabel(item.outcomes.provider)}`, value: item.statements.provider?.text ?? 'No statement.' },
							{ label: 'Decided', value: item.decidedAt ? formatQuoteDate(item.decidedAt) : '' },
						]}
						inlineAction={item.status === 'open' ? { key: 'decide', label: 'Decide', icon: 'check-square', tone: 'positive', onPress: () => { setOutcome(null); setDecisionError(''); setPending(item); } } : undefined}
					/>
				))}
				{cursor ? <AdminButton label={loading ? 'Loading…' : 'Load more'} icon="chevron-down" busy={loading} fullWidth onPress={() => void load(cursor)} /> : null}
			</View>
			<AdminDialog
				visible={Boolean(pending)}
				title="What happened?"
				description={outcome ? `${DECISIONS[outcome].detail} This is final and both of them are told.` : 'The decision is final and both of them are told.'}
				confirmLabel="Save decision"
				tone="positive"
				busy={busy}
				confirmDisabled={!outcome}
				onConfirm={() => void handleDecide()}
				onClose={() => { if (!busy) setPending(null); }}
			>
				<View style={{ gap: space.md }}>
					<AdminChoiceList label="Decision" value={outcome} disabled={busy} onChange={setOutcome} options={EHUB_APPOINTMENT_RESOLUTION_OUTCOMES.map((option) => ({ value: option, label: DECISIONS[option].label }))} />
					{decisionError ? <AdminState kind="inlineError" message={decisionError} /> : null}
				</View>
			</AdminDialog>
		</AdminScreen>
	);
}
