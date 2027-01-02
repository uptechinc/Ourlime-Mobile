import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { toast } from 'sonner-native';
import AdminButton from '@/components/admin/AdminButton';
import AdminDialog from '@/components/admin/AdminDialog';
import { AdminReasonField } from '@/components/admin/AdminReviewCard';
import { radius, space, type } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { adminRatingModerationService, type HiddenReply, type ModerationReview } from '@/lib/services/AdminRatingModerationService';
import { RATING_LIMITS } from '@/lib/types/ratings';

type RatingReplyModerationProps = {
	review: ModerationReview;
	onChange: (reply: ModerationReview['reply'], replyHidden: boolean) => void;
};

/** The seller's reply under a rating: hide it with a reason, or show it again. Nothing when there is no reply. */
export default function RatingReplyModeration({ review, onChange }: RatingReplyModerationProps) {
	const { colors } = useAppTheme();
	/** What was read of the hidden reply, and for which rating; nothing yet while it loads. */
	const [loadedReply, setLoadedReply] = useState<{ key: string; reply: HiddenReply | null } | null>(null);
	const [dialogOpen, setDialogOpen] = useState(false);
	const [reason, setReason] = useState('');
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const busyRef = useRef(false);
	const { kind, id, replyHidden } = review;
	const replyKey = `${kind}/${id}`;
	const isLoadingHidden = replyHidden && loadedReply?.key !== replyKey;
	const hidden = loadedReply?.key === replyKey ? loadedReply.reply : null;

	useEffect(() => {
		if (!replyHidden) return undefined;
		let active = true;
		adminRatingModerationService.readHiddenReply(kind, id)
			.then((reply) => { if (active) setLoadedReply({ key: replyKey, reply }); })
			.catch((readError: unknown) => {
				console.error('[RatingReplyModeration.readHiddenReply] Error:', readError instanceof Error ? readError.message : readError);
				if (active) setLoadedReply({ key: replyKey, reply: null });
			});
		// Shown again and then hidden with another reason: read it afresh.
		return () => { active = false; setLoadedReply(null); };
	}, [id, kind, replyHidden, replyKey]);

	if (!review.reply && !replyHidden) return null;

	const moderate = async (action: 'hide' | 'restore'): Promise<void> => {
		if (busyRef.current) return;
		busyRef.current = true;
		setBusy(true);
		setError(null);
		try {
			const result = await adminRatingModerationService.moderateReply({ kind, reviewId: id, action, ...(action === 'hide' ? { reason: reason.trim() } : {}) });
			onChange(result.reply ? { message: result.reply.message, repliedAtMs: Date.parse(result.reply.repliedAt) || null } : null, result.replyModeration === 'hidden');
			setDialogOpen(false);
			setReason('');
			toast.success(action === 'hide' ? 'Seller reply hidden. The rating stays as it is.' : 'Seller reply is visible again.');
		} catch (moderateError: unknown) {
			const message = moderateError instanceof Error ? moderateError.message : 'The reply could not be updated.';
			if (action === 'hide') setError(message);
			else toast.error(message);
		} finally {
			busyRef.current = false;
			setBusy(false);
		}
	};

	return (
		<View style={{ gap: space.sm, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.control }}>
			<Text style={[type.label, { color: colors.mutedText }]}>{replyHidden ? 'Seller reply (hidden)' : 'Seller reply'}</Text>
			<Text selectable style={[type.body, { color: colors.text }]}>{replyHidden ? hidden?.message ?? (isLoadingHidden ? 'Loading the reply…' : 'The text is not available.') : review.reply?.message}</Text>
			{replyHidden && hidden?.reason ? <Text style={[type.meta, { color: colors.mutedText }]}>Hidden for: {hidden.reason}</Text> : null}
			{replyHidden
				? <AdminButton label={busy ? 'Saving…' : 'Show reply again'} icon="rotate-ccw" tone="positive" busy={busy} onPress={() => void moderate('restore')} style={{ alignSelf: 'flex-start' }} />
				: <AdminButton label="Hide reply" icon="eye-off" tone="danger" onPress={() => { setReason(''); setError(null); setDialogOpen(true); }} style={{ alignSelf: 'flex-start' }} />}
			<AdminDialog
				visible={dialogOpen}
				tone="danger"
				icon="eye-off"
				title="Hide this seller reply?"
				description="Members no longer see the reply. The rating and the averages do not change. The seller can appeal."
				confirmLabel="Hide reply"
				busy={busy}
				confirmDisabled={!reason.trim() || reason.trim().length > RATING_LIMITS.moderationReason}
				onConfirm={() => void moderate('hide')}
				onClose={() => { if (!busy) setDialogOpen(false); }}
			>
				<AdminReasonField label="Reason (required)" value={reason} onChangeText={(next) => { setReason(next); setError(null); }} maxLength={RATING_LIMITS.moderationReason} editable={!busy} error={error} />
			</AdminDialog>
		</View>
	);
}
