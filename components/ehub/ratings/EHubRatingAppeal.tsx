import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Text, TextInput, View } from 'react-native';
import { SellerButton } from '@/components/ehub/EHubSellerFormParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { eHubRatingService, RatingAppealRequestError } from '@/lib/services/EHubRatingService';
import {
  RATING_APPEAL_STATUS_LABELS,
  RATING_LIMITS,
  type RatingAppealStateResponse,
  type RatingAppealSubject,
  type ReviewKind,
} from '@/lib/types/ratings';

type EHubRatingAppealProps = {
  kind: ReviewKind;
  subject: RatingAppealSubject;
  reviewId: string;
};

type AppealState = { status: 'loading' } | { status: 'ready'; state: RatingAppealStateResponse } | { status: 'unavailable' };

const UNAVAILABLE = 'Appeals are not available right now. Please try again later.';

/**
 * Shown only to the author of a rating a moderator hid ('review') or the seller whose reply a moderator hid ('reply'):
 * the moderator's reason, the appeal status, and the one appeal allowed per decision. Same contract as the website.
 */
export default function EHubRatingAppeal({ kind, subject, reviewId }: EHubRatingAppealProps) {
  const { colors } = useAppTheme();
  const requestRef = useRef(0);
  const pending = useRef(false);
  const [appeal, setAppeal] = useState<AppealState>({ status: 'loading' });
  const [isWriting, setIsWriting] = useState(false);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (): Promise<void> => {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setAppeal({ status: 'loading' });
    try {
      const state = await eHubRatingService.getAppealState({ kind, subject, reviewId });
      if (requestRef.current === requestId) setAppeal({ status: 'ready', state });
    } catch (caught: unknown) {
      console.warn('[EHubRatingAppeal.load] Error:', caught instanceof Error ? caught.message : 'Unknown error');
      if (requestRef.current === requestId) setAppeal({ status: 'unavailable' });
    }
  }, [kind, reviewId, subject]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSubmit(): Promise<void> {
    const message = draft.trim();
    if (pending.current || message.length < RATING_LIMITS.appealMessageMin) return;
    pending.current = true;
    setIsSending(true);
    setError('');
    try {
      const response = await eHubRatingService.submitAppeal({ kind, subject, reviewId, message });
      setAppeal((current) => current.status === 'ready'
        ? { status: 'ready', state: { ...current.state, canAppeal: false, reason: 'ALREADY_APPEALED', message: null, appeal: response.appeal } }
        : current);
      setIsWriting(false);
      setDraft('');
      AccessibilityInfo.announceForAccessibility('Your appeal was sent.');
    } catch (caught: unknown) {
      setError(caught instanceof RatingAppealRequestError ? caught.message : UNAVAILABLE);
      if (caught instanceof RatingAppealRequestError && (caught.reason === 'ALREADY_APPEALED' || caught.reason === 'NOT_HIDDEN')) void load();
    } finally {
      pending.current = false;
      setIsSending(false);
    }
  }

  const smallText = { color: colors.secondaryText, fontSize: 13 } as const;
  if (appeal.status === 'loading') return <ActivityIndicator size="small" color={colors.secondaryText} accessibilityLabel="Loading the appeal status" />;
  if (appeal.status === 'unavailable') {
    return <View style={{ gap: 6 }}>
      <Text style={smallText}>Appeal status isn&apos;t available right now.</Text>
      <SellerButton compact variant="secondary" label="Try again" onPress={() => void load()} />
    </View>;
  }
  const { state } = appeal;
  if (state.reason === 'NOT_HIDDEN' || state.reason === 'NOT_FOUND' || state.reason === 'SIGN_IN_REQUIRED') return null;
  const what = subject === 'reply' ? 'reply' : 'rating';
  const length = draft.trim().length;

  return <View accessibilityLabel={`Appeal for your hidden ${what}`} style={{ gap: 8, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.control }}>
    {state.moderationReason ? <Text style={smallText}><Text style={{ color: colors.text, fontWeight: '700' }}>Moderator&apos;s reason: </Text>{state.moderationReason}</Text> : null}
    {state.appeal ? <View style={{ gap: 4 }}>
      <Text accessibilityLiveRegion="polite" style={{ color: colors.text, fontWeight: '700', fontSize: 13 }}>{RATING_APPEAL_STATUS_LABELS[state.appeal.status]}</Text>
      <Text style={smallText}>Your appeal: {state.appeal.message}</Text>
      {state.appeal.resolutionNote ? <Text style={smallText}>Moderator&apos;s note: {state.appeal.resolutionNote}</Text> : null}
    </View> : state.canAppeal && !isWriting ? <SellerButton variant="secondary" label="Appeal this decision" onPress={() => { setError(''); setIsWriting(true); }} />
      : state.canAppeal ? null : <Text style={smallText}>{state.message}</Text>}
    {state.canAppeal && isWriting ? <>
      <Text style={{ color: colors.text, fontWeight: '700' }}>Why should your {what} be shown again?</Text>
      <TextInput accessibilityLabel={`Why should your ${what} be shown again?`} accessibilityHint={`One appeal for this decision. At least ${RATING_LIMITS.appealMessageMin} characters.`}
        value={draft} onChangeText={setDraft} maxLength={RATING_LIMITS.appealMessage} multiline editable={!isSending}
        style={{ minHeight: 84, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, textAlignVertical: 'top' }} />
      <Text style={{ color: colors.secondaryText, fontSize: 12 }}>One appeal for this decision · at least {RATING_LIMITS.appealMessageMin} characters · {length}/{RATING_LIMITS.appealMessage}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <SellerButton label="Send appeal" isLoading={isSending} disabled={isSending || length < RATING_LIMITS.appealMessageMin} onPress={() => void handleSubmit()} />
        <SellerButton variant="secondary" label="Cancel" disabled={isSending} onPress={() => { setError(''); setIsWriting(false); }} />
      </View>
    </> : null}
    {error ? <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{error}</Text> : null}
  </View>;
}
