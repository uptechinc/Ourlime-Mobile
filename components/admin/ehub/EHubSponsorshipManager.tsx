import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { toast } from 'sonner-native';
import AdminButton from '@/components/admin/AdminButton';
import AdminDialog from '@/components/admin/AdminDialog';
import AdminListRow from '@/components/admin/AdminListRow';
import { AdminReasonField } from '@/components/admin/AdminReviewCard';
import AdminSection from '@/components/admin/AdminSection';
import AdminState from '@/components/admin/AdminState';
import DateTimeField from '@/components/ui/DateTimeField';
import { ADMIN_MIN_TOUCH, radius, space, type } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { EHUB_SPONSORSHIP_MAX_DAYS, getSponsorshipWindowProblem, readSponsorshipDays, readStorefrontId, toSponsorshipWindow } from '@/lib/helpers/ehubSponsorshipWindow';
import { adminEHubService } from '@/lib/services/AdminEHubService';
import type { EHubSponsorshipRecord } from '@/lib/types/ehubDiscovery';

const DISCLOSURE_MAX_LENGTH = 300;
const DAY_MS = 86_400_000;
const formatDay = (value: string | null): string => (value ? new Date(value).toLocaleDateString('en-TT', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Port_of_Spain' }) : 'not set');
const describe = (record: EHubSponsorshipRecord): string => {
	if (record.live) return `Sponsored until ${formatDay(record.endsAt)}`;
	return record.active ? `Set for ${formatDay(record.startsAt)} to ${formatDay(record.endsAt)}` : 'Not sponsored';
};

/** Marks a storefront as sponsored for some days, or ends it. No payment is involved here. */
export default function EHubSponsorshipManager() {
	const { colors } = useAppTheme();
	const [records, setRecords] = useState<EHubSponsorshipRecord[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState('');
	const [lookup, setLookup] = useState('');
	const [lookupError, setLookupError] = useState('');
	const [lookingUp, setLookingUp] = useState(false);
	const [selected, setSelected] = useState<EHubSponsorshipRecord | null>(null);
	const [firstDay, setFirstDay] = useState<Date | null>(null);
	const [lastDay, setLastDay] = useState<Date | null>(null);
	const [disclosure, setDisclosure] = useState('');
	const [confirm, setConfirm] = useState<'set' | 'end' | null>(null);
	const [saveError, setSaveError] = useState('');
	const [busy, setBusy] = useState(false);
	const requestRef = useRef(0);

	const load = useCallback(async (): Promise<void> => {
		const requestId = ++requestRef.current;
		setLoading(true);
		setError('');
		try {
			const list = await adminEHubService.listSponsorships();
			if (requestRef.current === requestId) setRecords(list);
		} catch (loadError: unknown) {
			console.error('[EHubSponsorshipManager.load] Error:', loadError instanceof Error ? loadError.message : loadError);
			if (requestRef.current === requestId) setError(loadError instanceof Error ? loadError.message : 'The sponsorships could not be loaded.');
		} finally {
			if (requestRef.current === requestId) setLoading(false);
		}
	}, []);
	useEffect(() => { void load(); }, [load]);

	const select = (record: EHubSponsorshipRecord): void => {
		setSelected(record);
		setLookup(record.storeId);
		setDisclosure(record.disclosure);
		setLookupError('');
		const today = new Date();
		// A running or planned sponsorship keeps its days unless they are changed here.
		const saved = record.active ? readSponsorshipDays(record.startsAt, record.endsAt, today) : null;
		setFirstDay(saved?.firstDay ?? today);
		setLastDay(saved?.lastDay ?? new Date(today.getTime() + 29 * DAY_MS));
	};
	const handleLookup = async (): Promise<void> => {
		const storeId = readStorefrontId(lookup);
		if (!storeId || lookingUp) return;
		setLookingUp(true);
		setLookupError('');
		try {
			select(await adminEHubService.getSponsorship(storeId));
		} catch (findError: unknown) {
			setSelected(null);
			setLookupError(findError instanceof Error ? findError.message : 'Storefront not found.');
		} finally {
			setLookingUp(false);
		}
	};

	const windowProblem = getSponsorshipWindowProblem(firstDay, lastDay);
	const handleSave = async (): Promise<void> => {
		if (!selected || !confirm || busy) return;
		setBusy(true);
		setSaveError('');
		try {
			let record: EHubSponsorshipRecord;
			if (confirm === 'end') record = await adminEHubService.setSponsorship({ storeId: selected.storeId, active: false });
			else if (firstDay && lastDay) record = await adminEHubService.setSponsorship({ storeId: selected.storeId, active: true, disclosure: disclosure.trim(), ...toSponsorshipWindow(firstDay, lastDay) });
			else return;
			setSelected(record);
			setConfirm(null);
			toast.success(confirm === 'end' ? 'Sponsorship ended.' : 'Sponsorship saved.');
			void load();
		} catch (failure: unknown) {
			console.error('[EHubSponsorshipManager.handleSave] Error:', failure instanceof Error ? failure.message : failure);
			setSaveError(failure instanceof Error ? failure.message : 'The sponsorship could not be saved.');
		} finally {
			setBusy(false);
		}
	};

	const now = new Date();
	return (
		<View style={{ gap: space.lg }}>
			<Text style={[type.body, { color: colors.secondaryText }]}>
				Sponsored storefronts show in their own labelled row and carry the Sponsored label on their profile. The other results do not change, and no payment is taken here.
			</Text>

			<AdminSection title="Sponsored storefronts">
				{error ? <AdminState kind="inlineError" message={error} onRetry={() => void load()} /> : null}
				{loading && !records.length ? <AdminState kind="loading" variant="list" /> : null}
				{!loading && !error && !records.length ? <Text style={[type.body, { color: colors.mutedText }]}>No storefront is sponsored.</Text> : null}
				{records.map((record) => (
					<AdminListRow
						key={record.storeId}
						title={record.storeName}
						subtitle={`${formatDay(record.startsAt)} to ${formatDay(record.endsAt)}`}
						leading={{ kind: 'icon', name: 'star', tone: record.live ? 'positive' : 'pending' }}
						status={{ label: record.live ? 'Showing now' : 'Scheduled or ended', tone: record.live ? 'positive' : 'pending' }}
						onPress={() => select(record)}
						accessibilityHint="Opens this sponsorship below"
					/>
				))}
			</AdminSection>

			<AdminSection title="Set or end a sponsorship">
				<Text style={[type.label, { color: colors.mutedText }]}>Storefront link or ID</Text>
				<TextInput
					value={lookup}
					onChangeText={(next) => { setLookup(next); setLookupError(''); }}
					autoCapitalize="none"
					autoCorrect={false}
					placeholder="Paste the storefront’s link"
					placeholderTextColor={colors.mutedText}
					accessibilityLabel="Storefront link or ID"
					onSubmitEditing={() => void handleLookup()}
					returnKeyType="search"
					style={[type.body, { minHeight: ADMIN_MIN_TOUCH, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text }]}
				/>
				<AdminButton label={lookingUp ? 'Looking…' : 'Find storefront'} icon="search" busy={lookingUp} disabled={!lookup.trim()} onPress={() => void handleLookup()} />
				{lookupError ? <Text accessibilityRole="alert" style={[type.body, { color: colors.destructiveText }]}>{lookupError}</Text> : null}
				{selected ? (
					<View style={{ gap: space.md }}>
						<AdminListRow title={selected.storeName} subtitle={describe(selected)} leading={{ kind: 'icon', name: 'shopping-bag' }} />
						<DateTimeField label="First day" mode="date" placeholder="Choose a day" value={firstDay} onChange={(next) => { setFirstDay(next); if (lastDay && lastDay < next) setLastDay(next); }} minimumDate={now} maximumDate={new Date(now.getTime() + EHUB_SPONSORSHIP_MAX_DAYS * DAY_MS)} disabled={busy} />
						<DateTimeField label="Last day" mode="date" placeholder="Choose a day" value={lastDay} onChange={setLastDay} minimumDate={firstDay ?? now} disabled={busy} />
						{windowProblem ? <Text style={[type.body, { color: colors.warningText }]}>{windowProblem}</Text> : null}
						<AdminReasonField label="“Why am I seeing this?” text (optional, at least 20 characters)" value={disclosure} onChangeText={setDisclosure} maxLength={DISCLOSURE_MAX_LENGTH} editable={!busy} />
						<AdminButton
							label={selected.active ? 'Update sponsorship' : 'Sponsor this storefront'}
							icon="star"
							tone="positive"
							emphasis="primary"
							disabled={Boolean(windowProblem) || disclosure.trim().length > DISCLOSURE_MAX_LENGTH}
							onPress={() => { setSaveError(''); setConfirm('set'); }}
						/>
						{selected.active ? <AdminButton label="End sponsorship" icon="x" tone="danger" onPress={() => { setSaveError(''); setConfirm('end'); }} /> : null}
					</View>
				) : null}
			</AdminSection>

			<AdminDialog
				visible={Boolean(confirm && selected)}
				title={confirm === 'end' ? 'End this sponsorship?' : 'Save this sponsorship?'}
				description={selected ? (confirm === 'end'
					? `${selected.storeName} leaves the sponsored row and its profile loses the Sponsored label.`
					: `${selected.storeName} shows a Sponsored label from ${firstDay?.toLocaleDateString() ?? ''} to ${lastDay?.toLocaleDateString() ?? ''}, Trinidad and Tobago time.`) : undefined}
				confirmLabel={confirm === 'end' ? 'End sponsorship' : 'Save'}
				tone={confirm === 'end' ? 'danger' : 'positive'}
				busy={busy}
				onConfirm={() => void handleSave()}
				onClose={() => { if (!busy) setConfirm(null); }}
			>
				{saveError ? <AdminState kind="inlineError" message={saveError} /> : null}
			</AdminDialog>
		</View>
	);
}
