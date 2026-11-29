import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { Award, CheckCircle2 } from 'lucide-react-native';
import ScheduleSheet from '@/components/eLearning/schedule/ScheduleSheet';
import { ELearningButton, ELearningChip, StatusPill } from '@/components/eLearning/ELearningParts';
import { FieldMessage, Segmented } from '@/components/eLearning/instructor/InstructorForm';
import { CRITERIA_EFFECT_TEXT, REVIEW_RESOLUTION_PILL, certificateReviewService, formatReviewPercent } from '@/lib/services/CertificateReviewService';
import { serverMessage } from '@/lib/services/TeachingWorkflowService';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import type { CertificateReview, CertificateReviewOutcome } from '@/lib/types/certificateReviews';

type CertificateReviewsCardProps = { courseId: string };
type Stage = 'idle' | 'saving' | 'done';
const NOTE_MAX = 1000;
const OUTCOMES: readonly { value: CertificateReviewOutcome; label: string }[] = [{ value: 'keep', label: 'Keep the certificate' }, { value: 'revoke', label: 'Revoke it' }];

/**
 * Certificates flagged after a quiz answer-key correction changed the holder's score (course instructor and
 * administrators only). Nothing changes on its own: keep the certificate with a note, or revoke it with a reason
 * through the certificate's revocation. The learner is told the outcome; the public check never shows the review.
 */
export default function CertificateReviewsCard({ courseId }: CertificateReviewsCardProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [reviews, setReviews] = useState<CertificateReview[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [target, setTarget] = useState<CertificateReview | null>(null);
  const [outcome, setOutcome] = useState<CertificateReviewOutcome>('keep');
  const [note, setNote] = useState('');
  const [stage, setStage] = useState<Stage>('idle');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const result = await certificateReviewService.list(courseId, showAll ? 'all' : 'open');
      setReviews(result.reviews);
      setTruncated(result.truncated);
    } catch (loadFailure: unknown) {
      console.error('[CertificateReviewsCard.load] Error:', loadFailure instanceof Error ? loadFailure.message : 'Unknown error');
      setLoadError(serverMessage(loadFailure, 'Certificate reviews could not load.'));
    } finally {
      setIsLoading(false);
    }
  }, [courseId, showAll]);

  useEffect(() => { void load(); }, [load]);

  const open = (review: CertificateReview) => {
    setTarget(review);
    setOutcome('keep');
    setNote('');
    setStage('idle');
    setError(null);
  };
  const close = () => { if (stage !== 'saving') setTarget(null); };

  const handleSave = async () => {
    if (!target) return;
    if (note.trim().length < 5) { setError(outcome === 'revoke' ? 'Write the reason for revoking; the learner reads it.' : 'Write a short note on why the certificate stands.'); return; }
    setStage('saving');
    setError(null);
    try {
      await certificateReviewService.resolve(target.id, outcome, note);
      setStage('done');
      void load();
    } catch (saveError: unknown) {
      console.error('[CertificateReviewsCard.handleSave] Error:', saveError instanceof Error ? saveError.message : 'Unknown error');
      setError(serverMessage(saveError, 'Your decision could not be saved. Please try again.'));
      setStage('idle');
    }
  };

  const openCount = reviews.filter((review) => review.status === 'open').length;

  return (
    <View style={styles.section}>
      <View style={styles.headRow}>
        <Award size={18} color={colors.warningText} />
        <Text accessibilityRole="header" style={[styles.label, styles.flexText]}>Certificate reviews{openCount > 0 ? ` (${openCount} open)` : ''}</Text>
        <ELearningChip label={showAll ? 'Open only' : 'Show resolved'} isSelected={showAll} onPress={() => setShowAll((value) => !value)} />
      </View>
      <Text style={styles.muted}>A quiz answer-key correction changed these learners’ scores. Their certificates stay valid until you decide.</Text>
      {isLoading ? (
        <View accessibilityLiveRegion="polite" style={styles.row}><ActivityIndicator color={colors.accent} /><Text style={styles.muted}>Loading…</Text></View>
      ) : loadError ? (
        <View style={styles.block}>
          <FieldMessage error={loadError} />
          <ELearningButton label="Try again" variant="secondary" onPress={() => void load()} />
        </View>
      ) : reviews.length === 0 ? (
        <Text style={styles.muted}>{showAll ? 'No certificate reviews in this course.' : 'No open certificate reviews.'}</Text>
      ) : (
        reviews.map((review) => (
          <View key={review.id} style={styles.card}>
            <Text style={styles.student} numberOfLines={1}>{review.studentName}</Text>
            <Text style={styles.item} numberOfLines={2}>{review.lessonTitle} · best score {formatReviewPercent(review.previousBestPercent)} → {formatReviewPercent(review.newBestPercent)}</Text>
            <Text style={styles.muted}>{CRITERIA_EFFECT_TEXT[review.criteriaEffect]}</Text>
            {review.note ? <Text style={styles.muted} numberOfLines={3}>Decision: {review.note}</Text> : null}
            {review.status === 'open' ? (
              <ELearningButton label="Review" variant="secondary" accessibilityLabel={`Review the certificate of ${review.studentName}`} onPress={() => open(review)} />
            ) : (
              <StatusPill label={REVIEW_RESOLUTION_PILL[review.outcome ?? 'keep'].label} tone={REVIEW_RESOLUTION_PILL[review.outcome ?? 'keep'].tone} />
            )}
          </View>
        ))
      )}
      {truncated ? <Text style={styles.muted}>Showing the first 100 reviews. Resolve some to see the rest.</Text> : null}

      <ScheduleSheet
        visible={target !== null}
        title={stage === 'done' ? (outcome === 'revoke' ? 'Certificate revoked' : 'Certificate kept') : 'Review the certificate'}
        description={target && stage === 'idle' ? `${target.studentName} · ${target.lessonTitle}` : undefined}
        onClose={close}
        footer={stage === 'idle' ? (
          <>
            <ELearningButton label="Cancel" variant="secondary" onPress={close} />
            <ELearningButton label={outcome === 'revoke' ? 'Revoke' : 'Keep'} variant={outcome === 'revoke' ? 'danger' : 'primary'} onPress={() => void handleSave()} isDisabled={!note.trim()} />
          </>
        ) : stage === 'done' ? <ELearningButton label="Close" onPress={close} /> : null}
      >
        {target && stage === 'idle' ? (
          <View style={styles.body}>
            <View style={styles.quote}>
              <Text style={styles.text}>Best score {formatReviewPercent(target.previousBestPercent)} before the correction, {formatReviewPercent(target.newBestPercent)} after.</Text>
              <Text style={styles.text}>{CRITERIA_EFFECT_TEXT[target.criteriaEffect]}</Text>
              {target.attempts.map((attempt) => (
                <Text key={attempt.attemptId} style={styles.small}>Attempt: {attempt.previousScore}/{attempt.maxScore} → {attempt.score}/{attempt.maxScore}</Text>
              ))}
              {target.correctionReason ? <Text style={styles.small}>Correction: {target.correctionReason}</Text> : null}
            </View>
            <Segmented label="Decision" options={OUTCOMES} value={outcome} onChange={(value) => { setOutcome(value); setError(null); }} />
            <View style={styles.field}>
              <Text style={styles.label}>{outcome === 'revoke' ? 'Reason for revoking' : 'Your note'} <Text style={styles.required}>*</Text></Text>
              <TextInput
                accessibilityLabel={outcome === 'revoke' ? 'Reason for revoking' : 'Your note'}
                value={note}
                onChangeText={setNote}
                multiline
                maxLength={NOTE_MAX}
                placeholder={outcome === 'revoke' ? 'The learner sees this on their certificate.' : 'Why the certificate stands.'}
                placeholderTextColor={colors.mutedText}
                style={styles.input}
              />
            </View>
            <FieldMessage error={error ?? undefined} />
          </View>
        ) : stage === 'saving' ? (
          <View accessibilityLiveRegion="polite" style={styles.center}>
            <ActivityIndicator size="large" color={colors.accent} />
            <Text style={styles.stageTitle}>Saving your decision…</Text>
          </View>
        ) : stage === 'done' ? (
          <View accessibilityLiveRegion="polite" style={styles.center}>
            <View style={styles.successBadge}><CheckCircle2 size={30} color={colors.successText} /></View>
            <Text style={styles.stageTitle}>{outcome === 'revoke' ? 'The certificate was revoked' : 'The certificate stands'}</Text>
            <Text style={styles.muted}>The learner was told.{outcome === 'revoke' ? ' The public check now shows it as revoked.' : ''}</Text>
          </View>
        ) : null}
      </ScheduleSheet>
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  section: { padding: 12, gap: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  block: { gap: 8 },
  flexText: { flex: 1, minWidth: 0 },
  card: { gap: 4, paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  student: { color: colors.text, fontSize: 15, fontWeight: '700' },
  item: { color: colors.text, fontSize: 14 },
  body: { gap: 14 },
  quote: { padding: 12, gap: 6, borderRadius: 12, backgroundColor: colors.control },
  field: { gap: 8 },
  label: { color: colors.text, fontSize: 14, fontWeight: '700' },
  required: { color: colors.destructiveText },
  text: { color: colors.text, fontSize: 14, lineHeight: 20 },
  small: { color: colors.mutedText, fontSize: 12, lineHeight: 16 },
  muted: { color: colors.mutedText, fontSize: 13, lineHeight: 18 },
  input: { minHeight: 110, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, fontSize: 15, textAlignVertical: 'top' },
  center: { alignItems: 'center', gap: 10, paddingVertical: 20 },
  stageTitle: { color: colors.text, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  successBadge: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.successSurface },
});
