import { useState } from 'react';
import { Text, View } from 'react-native';
import { toast } from 'sonner-native';
import AdminButton from '@/components/admin/AdminButton';
import AdminDialog from '@/components/admin/AdminDialog';
import AdminState from '@/components/admin/AdminState';
import DateTimeField from '@/components/ui/DateTimeField';
import { space, type } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { auth } from '@/lib/firebaseConfig';
import { AdminWorkspaceService, type AdminBetaRecord } from '@/lib/services/AdminWorkspaceService';
import { afterModalClose } from '@/lib/utils/afterModalClose';

type TesterRecordActionsProps = {
	record: AdminBetaRecord;
	disabled: boolean;
	onBusyChange: (busy: boolean) => void;
	/** The expiry was changed on the server. */
	onExtended: (expiresAtMs: number) => void;
	/** The record no longer exists. */
	onDeleted: () => void;
};

const workspaceService = AdminWorkspaceService.getInstance();
const DELETE_COPY: { readonly [kind in AdminBetaRecord['kind']]: { button: string; body: string; done: string } } = {
	application: { button: 'Delete application', body: 'The rejected application is deleted. This cannot be undone.', done: 'Application deleted.' },
	invitation: { button: 'Delete invitation', body: 'This deletes the invitation, and every other unused invitation and application with the same email. This cannot be undone.', done: 'Invitation deleted.' },
	tester: { button: 'Delete this member’s account', body: 'This deletes the member’s whole Ourlime account with everything in it, not only their place as a tester. This cannot be undone.', done: 'The account was deleted.' },
};

/** Changes when an invitation ends, and deletes an application, invitation or tester. */
export default function TesterRecordActions({ record, disabled, onBusyChange, onExtended, onDeleted }: TesterRecordActionsProps) {
	const { colors } = useAppTheme();
	const [expiry, setExpiry] = useState<Date | null>(record.expiresAtMs ? new Date(record.expiresAtMs) : null);
	const [busy, setBusy] = useState<'extend' | 'delete' | null>(null);
	const [confirming, setConfirming] = useState(false);
	const [error, setError] = useState('');
	const copy = DELETE_COPY[record.kind];
	const canExtend = record.kind === 'invitation' && (record.status === 'invited' || record.status === 'expired');
	const isSelf = record.kind === 'tester' && record.id === auth.currentUser?.uid;
	const canDelete = record.kind === 'application' ? record.status === 'rejected' : record.kind === 'invitation' ? record.status !== 'registered' : !isSelf;

	const run = async (action: 'extend' | 'delete', task: () => Promise<void>): Promise<void> => {
		if (busy || disabled) return;
		setBusy(action);
		onBusyChange(true);
		setError('');
		try {
			await task();
		} catch (actionError: unknown) {
			console.error(`[TesterRecordActions.${action}] Error:`, actionError instanceof Error ? actionError.message : actionError);
			setError(actionError instanceof Error ? actionError.message : 'That did not work. Please try again.');
		} finally {
			setBusy(null);
			onBusyChange(false);
		}
	};
	const handleExtend = (): Promise<void> => run('extend', async () => {
		if (!expiry || expiry.getTime() <= Date.now()) throw new Error('Choose a time in the future.');
		await workspaceService.extendBetaInvitation(record.id, expiry);
		toast.success('The new end date is saved.');
		onExtended(expiry.getTime());
	});
	const handleDelete = (): Promise<void> => run('delete', async () => {
		await workspaceService.deleteBetaRecord(record);
		setConfirming(false);
		toast.success(copy.done);
		// The record around this confirmation closes too; an iPhone cannot close both at once.
		afterModalClose(onDeleted);
	});

	return (
		<View style={{ gap: space.sm }}>
			{canExtend ? (
				<>
					<DateTimeField label="Invitation ends" mode="datetime" placeholder="No end date" value={expiry} onChange={setExpiry} minimumDate={new Date()} disabled={disabled || busy !== null} />
					<AdminButton label="Save end date" icon="clock" busy={busy === 'extend'} disabled={disabled || !expiry || expiry.getTime() === record.expiresAtMs} fullWidth onPress={() => void handleExtend()} />
				</>
			) : null}
			{error && !confirming ? <AdminState kind="inlineError" message={error} /> : null}
			{isSelf ? <Text style={[type.meta, { color: colors.mutedText }]}>This is your own account, so you cannot delete it here.</Text> : null}
			{canDelete ? <AdminButton label={copy.button} icon="trash-2" tone="danger" disabled={disabled || busy !== null} fullWidth onPress={() => { setError(''); setConfirming(true); }} /> : null}
			<AdminDialog
				visible={confirming}
				tone="danger"
				icon="trash-2"
				title={record.kind === 'tester' ? `Delete ${record.name}’s account?` : `Delete ${record.name}?`}
				description={copy.body}
				confirmLabel="Delete"
				requireText={record.kind === 'tester' ? 'DELETE' : undefined}
				busy={busy === 'delete'}
				onConfirm={() => void handleDelete()}
				onClose={() => { if (!busy) setConfirming(false); }}
			>
				{error ? <AdminState kind="inlineError" message={error} /> : null}
			</AdminDialog>
		</View>
	);
}
