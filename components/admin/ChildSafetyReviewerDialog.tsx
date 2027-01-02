import { useState } from 'react';
import { View } from 'react-native';
import { toast } from 'sonner-native';
import AdminDialog from '@/components/admin/AdminDialog';
import AdminMemberPicker, { type AdminPickedMember } from '@/components/admin/AdminMemberPicker';
import { AdminChoiceList, AdminReasonField } from '@/components/admin/AdminReviewCard';
import { space } from '@/lib/admin/adminTokens';
import { childSafetyReportService } from '@/lib/services/ChildSafetyReportService';

const REASON_MIN_LENGTH = 3;

type ReviewerChange = 'grant' | 'revoke';
type ChildSafetyReviewerDialogProps = { visible: boolean; onClose: () => void };

/** Lets an administrator give a member access to restricted child-safety cases, or take it away. The server checks the administrator. */
export default function ChildSafetyReviewerDialog({ visible, onClose }: ChildSafetyReviewerDialogProps) {
	const [member, setMember] = useState<AdminPickedMember | null>(null);
	const [change, setChange] = useState<ReviewerChange>('grant');
	const [reason, setReason] = useState('');
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const handleConfirm = async (): Promise<void> => {
		if (!member || busy) return;
		if (reason.trim().length < REASON_MIN_LENGTH) {
			setError('Enter a reason of at least 3 characters.');
			return;
		}
		setBusy(true);
		setError(null);
		try {
			await childSafetyReportService.setReviewer(member.userId, change === 'grant', reason.trim());
			toast.success(change === 'grant' ? `${member.name} can now review restricted cases.` : `${member.name} can no longer review restricted cases.`);
			setMember(null);
			setReason('');
			setChange('grant');
			onClose();
		} catch (saveError: unknown) {
			console.error('[ChildSafetyReviewerDialog.handleConfirm] Error:', saveError instanceof Error ? saveError.message : saveError);
			setError(saveError instanceof Error && saveError.message ? saveError.message : 'Reviewer access was not changed.');
		} finally {
			setBusy(false);
		}
	};

	return (
		<AdminDialog
			visible={visible}
			title="Reviewer access"
			description="Reviewers can open restricted child-safety cases. Being a moderator is not enough on its own."
			confirmLabel={change === 'grant' ? 'Give access' : 'Remove access'}
			tone={change === 'grant' ? 'positive' : 'danger'}
			icon="shield"
			busy={busy}
			confirmDisabled={!member || reason.trim().length < REASON_MIN_LENGTH}
			onConfirm={() => void handleConfirm()}
			onClose={() => { if (!busy) onClose(); }}
		>
			<View style={{ gap: space.lg }}>
				<AdminMemberPicker label="Member" value={member} onChange={setMember} disabled={busy} />
				<AdminChoiceList
					label="Change"
					value={change}
					disabled={busy}
					onChange={setChange}
					options={[{ value: 'grant', label: 'Give access' }, { value: 'revoke', label: 'Remove access' }]}
				/>
				<AdminReasonField label="Reason (required)" value={reason} onChangeText={(next) => { setReason(next); setError(null); }} maxLength={1000} editable={!busy} error={error} />
			</View>
		</AdminDialog>
	);
}
