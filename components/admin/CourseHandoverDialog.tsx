import { useRef, useState } from 'react';
import { Switch, Text, TextInput, View } from 'react-native';
import { toast } from 'sonner-native';
import AdminDialog from '@/components/admin/AdminDialog';
import AdminMemberPicker, { type AdminPickedMember } from '@/components/admin/AdminMemberPicker';
import { AdminReasonField } from '@/components/admin/AdminReviewCard';
import AdminState from '@/components/admin/AdminState';
import { ADMIN_MIN_TOUCH, getAdminTone, radius, space, type } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { courseStaffingService, readCourseReference } from '@/lib/services/CourseStaffingService';

type CourseHandoverDialogProps = { onClose: () => void };

const REASON_MIN = 10;
const REASON_MAX = 500;

/**
 * Gives a course to another verified instructor at once, for an instructor who left. Two steps: fill in, then confirm.
 * The server checks the administrator, the new instructor and the course again, and keeps the reason in its audit log.
 */
export default function CourseHandoverDialog({ onClose }: CourseHandoverDialogProps) {
	const { colors } = useAppTheme();
	const positive = getAdminTone(colors, 'positive');
	const [course, setCourse] = useState('');
	const [member, setMember] = useState<AdminPickedMember | null>(null);
	const [reason, setReason] = useState('');
	const [keepAsAssistant, setKeepAsAssistant] = useState(false);
	const [confirming, setConfirming] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState('');
	const busyRef = useRef(false);
	const courseId = readCourseReference(course);
	const reasonLength = reason.trim().length;
	const ready = Boolean(courseId && member?.userName && reasonLength >= REASON_MIN && reasonLength <= REASON_MAX);

	const handleConfirm = async (): Promise<void> => {
		if (!ready || !member || busyRef.current) return;
		if (!confirming) {
			setError('');
			setConfirming(true);
			return;
		}
		busyRef.current = true;
		setBusy(true);
		setError('');
		try {
			const transfer = await courseStaffingService.adminTransfer(courseId, member.userName, keepAsAssistant, reason);
			toast.success(`“${transfer.courseTitle}” now belongs to ${transfer.toName}.`);
			onClose();
		} catch (transferError: unknown) {
			console.error('[CourseHandoverDialog.handleConfirm] Error:', transferError instanceof Error ? transferError.message : transferError);
			setError(transferError instanceof Error ? transferError.message : 'The course could not be handed over.');
			setConfirming(false);
		} finally {
			busyRef.current = false;
			setBusy(false);
		}
	};

	return (
		<AdminDialog
			visible
			title={confirming ? `Hand this course to @${member?.userName ?? ''} now?` : 'Hand over a course'}
			description={confirming
				? `The current instructor loses instructor access at once${keepAsAssistant ? ', but stays on as an assistant of every class' : ''}. Learners keep their place and their work.`
				: 'For a course whose instructor has left. The new instructor must be verified.'}
			icon="repeat"
			tone="pending"
			confirmLabel={confirming ? 'Hand over' : 'Continue'}
			confirmDisabled={!ready}
			busy={busy}
			onConfirm={() => void handleConfirm()}
			onClose={() => {
				if (busy) return;
				if (confirming) setConfirming(false);
				else onClose();
			}}
		>
			{confirming ? null : (
				<View style={{ gap: space.md }}>
					<View style={{ gap: space.xs }}>
						<Text style={[type.label, { color: colors.secondaryText }]}>Course link or ID</Text>
						<TextInput
							value={course}
							onChangeText={setCourse}
							autoCapitalize="none"
							autoCorrect={false}
							maxLength={300}
							accessibilityLabel="Course link or ID"
							style={[type.body, { minHeight: ADMIN_MIN_TOUCH, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text }]}
						/>
						{course.trim() && !courseId ? <Text style={[type.meta, { color: getAdminTone(colors, 'danger').text }]}>That is not a course link or ID.</Text> : null}
					</View>
					<AdminMemberPicker label="New instructor" value={member} onChange={setMember} />
					<AdminReasonField label={`Reason (at least ${REASON_MIN} characters, kept in the record)`} value={reason} onChangeText={setReason} maxLength={REASON_MAX} />
					<View style={{ minHeight: ADMIN_MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
						<Text style={[type.body, { flex: 1, color: colors.text }]}>Keep the current instructor as an assistant of every class</Text>
						<Switch value={keepAsAssistant} onValueChange={setKeepAsAssistant} accessibilityLabel="Keep the current instructor as an assistant" trackColor={{ false: colors.border, true: positive.text }} />
					</View>
					{error ? <AdminState kind="inlineError" message={error} /> : null}
				</View>
			)}
		</AdminDialog>
	);
}
