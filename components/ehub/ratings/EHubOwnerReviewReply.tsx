import { useRef, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { SellerButton } from '@/components/ehub/EHubSellerFormParts';
import EHubRatingAppeal from '@/components/ehub/ratings/EHubRatingAppeal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { eHubRatingService } from '@/lib/services/EHubRatingService';
import { RATING_LIMITS, type EHubReviewReplyRequest, type EHubReviewReplyResult, type ReplyModerationState } from '@/lib/types/ratings';

type EHubOwnerReviewReplyProps = Pick<EHubReviewReplyRequest, 'kind' | 'reviewId'> & {
  initialReply: EHubReviewReplyResult;
  canReply: boolean;
  /** 'hidden' when a moderator hid the reply: members see nothing, the seller sees why and may appeal. */
  moderation?: ReplyModerationState;
};

export default function EHubOwnerReviewReply({ kind, reviewId, initialReply, canReply, moderation = null }: EHubOwnerReviewReplyProps) {
  const { colors } = useAppTheme();
  const pending = useRef(false);
  const [saved, setSaved] = useState(initialReply);
  const [draft, setDraft] = useState(initialReply.reply?.message ?? '');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSave(message: string | null) {
    if (!canReply || pending.current) return;
    pending.current = true;
    setSaving(true);
    setError('');
    try {
      setSaved(await eHubRatingService.setOwnerReply({ kind, reviewId, expectedRevision: saved.revision, message }));
      setEditing(false);
    } catch {
      setError('The reply could not be saved. Refresh the reviews and try again.');
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  if (moderation === 'hidden') {
    if (!canReply) return null;
    return <View style={{ gap: 8 }}>
      <Text style={{ color: colors.text, fontWeight: '700' }}>A moderator hid your reply. Members cannot see it.</Text>
      <EHubRatingAppeal kind={kind} subject="reply" reviewId={reviewId} />
    </View>;
  }

  return <View style={{ gap: 8 }}>
    {saved.reply ? <View style={{ gap: 4, padding: 10, borderRadius: 12, borderLeftWidth: 2, borderLeftColor: colors.accent, backgroundColor: colors.control }}>
      <Text style={{ color: colors.text, fontWeight: '700' }}>{kind === 'service' ? 'Reply from the provider' : 'Reply from the seller'}</Text>
      <Text style={{ color: colors.secondaryText }}>{saved.reply.message}</Text>
    </View> : null}
    {canReply && !editing ? <SellerButton variant="secondary" label={saved.reply ? 'Edit reply' : 'Reply publicly'} onPress={() => {
      setDraft(saved.reply?.message ?? '');
      setEditing(true);
    }} /> : null}
    {canReply && editing ? <>
      <Text style={{ color: colors.text, fontWeight: '700' }}>Public reply</Text>
      <TextInput accessibilityLabel="Public reply" value={draft} onChangeText={setDraft} maxLength={RATING_LIMITS.ownerReply} multiline editable={!saving}
        style={{ minHeight: 84, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, textAlignVertical: 'top' }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <SellerButton label="Publish reply" isLoading={saving} disabled={saving || !draft.trim() || draft.trim() === saved.reply?.message} onPress={() => void handleSave(draft.trim())} />
        <SellerButton variant="secondary" label="Cancel" disabled={saving} onPress={() => { setError(''); setEditing(false); }} />
        {saved.reply ? <SellerButton variant="secondary" label="Remove reply" disabled={saving} onPress={() => void handleSave(null)} /> : null}
      </View>
      {error ? <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{error}</Text> : null}
    </> : null}
  </View>;
}
