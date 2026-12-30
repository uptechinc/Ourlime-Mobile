import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BadgeCheck } from 'lucide-react-native';
import { ELearningButton, ELearningEmptyState, ELearningHeader, ELEARNING_GUTTER, StatusPill, type ELearningTone } from '@/components/eLearning/ELearningParts';
import CustomModal from '@/components/ui/CustomModal';
import CapstoneCriterionEditor from '@/components/eLearning/capstones/CapstoneCriterionEditor';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useLearningFeatures } from '@/lib/services/LearningFeatureService';
import { capstoneFlagLabel, capstoneStatusLabel, learningCollaborationService } from '@/lib/services/LearningCollaborationService';
import { serverMessage } from '@/lib/services/TeachingWorkflowService';
import type { CapstoneProjectChoice, CourseCapstoneState, CourseCapstoneSubmission } from '@/lib/types/learningCollaboration';

type Decision = { submission: CourseCapstoneSubmission; kind: 'verify' | 'reject' | 'keep' | 'revoke' };
const tone = (status: CourseCapstoneSubmission['status']): ELearningTone => (status === 'verified' ? 'success' : status === 'flagged' ? 'warning' : status === 'rejected' || status === 'revoked' ? 'danger' : 'neutral');

/**
 * A course's capstone in the app (Round 3, flag `capstones`, off by default): learners link a completed eProjects
 * project in which they hold a consented outcome credit; the course owner verifies it, or decides on a flag raised when
 * the credit is withdrawn (never an automatic revocation). The owner or an administrator also sets the criterion here.
 */
export default function CourseCapstoneScreen() {
  const router = useRouter();
  const { courseId } = useLocalSearchParams<{ courseId: string }>();
  const id = typeof courseId === 'string' ? courseId : '';
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const features = useLearningFeatures();
  const [state, setState] = useState<CourseCapstoneState | null>(null);
  const [choices, setChoices] = useState<CapstoneProjectChoice[] | null>(null);
  const [submissions, setSubmissions] = useState<CourseCapstoneSubmission[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setError(null);
    try {
      const loaded = await learningCollaborationService.getCapstone(id);
      setState(loaded);
      if (loaded.canManage) setSubmissions(await learningCollaborationService.capstoneSubmissions(id));
      else if (loaded.criterion?.required && loaded.submission?.status !== 'verified' && loaded.submission?.status !== 'flagged') setChoices(await learningCollaborationService.capstoneChoices(id));
    } catch (loadError: unknown) {
      console.error('[CourseCapstoneScreen.load] Error:', loadError instanceof Error ? loadError.message : 'Unknown error');
      setError(serverMessage(loadError, 'The capstone could not load.'));
    }
  }, [id]);
  useEffect(() => { if (features.capstones) void load(); }, [features.capstones, load]);

  const act = async (task: () => Promise<string>) => {
    setBusy(true);
    try {
      setNotice(await task());
      setConfirming(false);
      setDecision(null);
      setNote('');
      await load();
    } catch (actError: unknown) {
      console.error('[CourseCapstoneScreen.act] Error:', actError instanceof Error ? actError.message : 'Unknown error');
      setConfirming(false);
      setDecision(null);
      setNotice(serverMessage(actError, 'That did not work. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const confirm = () => {
    if (!decision) return;
    const { submission, kind } = decision;
    void act(async () => {
      if (kind === 'verify' || kind === 'reject') await learningCollaborationService.reviewCapstone(id, submission.userId, kind, note.trim());
      else await learningCollaborationService.resolveCapstoneFlag(id, submission.userId, kind, note.trim());
      return kind === 'verify' ? 'Verified. The certificate is issued if everything else is done.' : kind === 'revoke' ? 'Certificate revoked.' : 'Saved.';
    });
  };
  const needsNote = decision !== null && decision.kind !== 'verify';

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ELearningHeader title="Capstone" subtitle="A verified project outcome" onBack={() => router.back()} />
      {!features.capstones ? (
        <ELearningEmptyState icon={<BadgeCheck size={28} color={colors.mutedText} />} title="Capstones are not available yet" hint="This course's certificate needs only its lessons, quizzes and assignments." />
      ) : state === null && !error ? (
        <View style={styles.center}><ActivityIndicator color={colors.accent} accessibilityLabel="Loading the capstone" /></View>
      ) : (
        <KeyboardSafeView style={styles.flex}>
        <ScrollView contentContainerStyle={styles.column} keyboardShouldPersistTaps="handled">
          {error ? (
            <View style={styles.card}>
              <Text accessibilityRole="alert" style={styles.error}>{error}</Text>
              <ELearningButton label="Try again" variant="secondary" onPress={() => void load()} />
            </View>
          ) : null}
          {state?.canManage ? (
            <CapstoneCriterionEditor key={`${state.criterion?.updatedAt ?? 'none'}:${state.criterion?.required === true}`} courseId={id} criterion={state.criterion}
              onSaved={(message) => { setNotice(message); void load(); }} />
          ) : null}
          {state && !state.criterion?.required ? <Text style={styles.empty}>{state.canManage ? 'This course does not ask for a capstone. Turn on the requirement above to ask for one.' : 'This course has no capstone.'}</Text> : null}
          {state?.criterion?.required && !state.canManage ? (
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.heading}>{state.criterion.title}</Text>
              {state.criterion.description ? <Text style={styles.body}>{state.criterion.description}</Text> : null}
              {!state.canManage ? <Text style={styles.muted}>Linking shares the project&apos;s name and a short outcome summary with your instructor. Nothing is published.</Text> : null}
            </View>
          ) : null}
          {state && !state.canManage && state.submission ? (
            <View style={styles.card}>
              <StatusPill label={capstoneStatusLabel(state.submission.status)} tone={tone(state.submission.status)} />
              <Text style={styles.title}>{state.submission.snapshot.projectName}</Text>
              <Text style={styles.muted}>{state.submission.snapshot.outcomeSummary}</Text>
              {state.submission.note ? <Text style={styles.body}>Instructor&apos;s note: {state.submission.note}</Text> : null}
              {state.submission.status === 'flagged' ? <Text style={styles.warning}>{capstoneFlagLabel(state.submission.flagReason)} Your instructor will decide; your certificate stays valid meanwhile.</Text> : null}
            </View>
          ) : null}
          {state && !state.canManage && choices ? (
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.title}>{state.submission ? 'Link a different project' : 'Choose a project'}</Text>
              {choices.length === 0 ? <Text style={styles.muted}>No project qualifies yet: it must be completed with a recorded outcome that credits you, and you must have agreed to be credited.</Text> : null}
              {choices.map((choice) => (
                <View key={choice.projectId} style={styles.choice}>
                  <Text style={styles.title}>{choice.projectName}</Text>
                  <Text style={styles.muted}>{choice.outcomeSummary}</Text>
                  <ELearningButton label="Link this project" isBusy={busy} onPress={() => void act(async () => { await learningCollaborationService.linkCapstone(id, choice.projectId); return 'Linked. Your instructor will verify it.'; })} />
                </View>
              ))}
            </View>
          ) : null}
          {state?.canManage ? (
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.title}>Linked projects</Text>
              {!state.canVerify ? <Text style={styles.muted}>Only the course owner verifies capstones.</Text> : null}
              {submissions?.length === 0 ? <Text style={styles.muted}>No learner has linked a project yet.</Text> : null}
              {(submissions ?? []).map((submission) => (
                <View key={submission.userId} style={styles.choice}>
                  <StatusPill label={capstoneStatusLabel(submission.status)} tone={tone(submission.status)} />
                  <Text style={styles.title}>{submission.learnerName || 'Learner'} · {submission.snapshot.projectName}</Text>
                  <Text style={styles.muted}>{submission.snapshot.outcomeSummary}</Text>
                  {submission.status === 'flagged' ? <Text style={styles.warning}>{capstoneFlagLabel(submission.flagReason)} The certificate stays valid until you decide.</Text> : null}
                  {state.canVerify && submission.status === 'pending' ? (
                    <View style={styles.row}>
                      <ELearningButton label="Verify" onPress={() => { setNote(''); setDecision({ submission, kind: 'verify' }); }} style={styles.flex} />
                      <ELearningButton label="Not accepted" variant="secondary" onPress={() => { setNote(''); setDecision({ submission, kind: 'reject' }); }} style={styles.flex} />
                    </View>
                  ) : null}
                  {state.canVerify && submission.status === 'flagged' ? (
                    <View style={styles.row}>
                      <ELearningButton label="Keep" variant="secondary" onPress={() => { setNote(''); setDecision({ submission, kind: 'keep' }); }} style={styles.flex} />
                      <ELearningButton label="Revoke" variant="danger" onPress={() => { setNote(''); setDecision({ submission, kind: 'revoke' }); }} style={styles.flex} />
                    </View>
                  ) : null}
                  {decision?.submission.userId === submission.userId ? (
                    <View style={styles.choice}>
                      <Text style={styles.label}>{needsNote ? 'Note (required)' : 'Note (optional)'}</Text>
                      <TextInput value={note} onChangeText={setNote} multiline maxLength={1000} accessibilityLabel="Note" placeholderTextColor={colors.mutedText} style={styles.input} />
                      <View style={styles.row}>
                        <ELearningButton label="Continue" isDisabled={needsNote && !note.trim()} onPress={() => setConfirming(true)} style={styles.flex} />
                        <ELearningButton label="Cancel" variant="secondary" onPress={() => { setDecision(null); setNote(''); }} style={styles.flex} />
                      </View>
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}
          <CopyrightFooter />
        </ScrollView>
        </KeyboardSafeView>
      )}
      <CustomModal
        visible={confirming && decision !== null}
        type={decision?.kind === 'revoke' ? 'warning' : 'info'}
        title={decision?.kind === 'verify' ? 'Verify this capstone?' : decision?.kind === 'reject' ? 'Not accept this capstone?' : decision?.kind === 'revoke' ? 'Revoke the certificate?' : 'Keep the certificate?'}
        message={decision?.kind === 'verify' ? 'Ourlime checks the project, the membership and the consented credit again and keeps a snapshot.' : decision?.kind === 'revoke' ? 'The public check will show the certificate as revoked. Your note is the reason.' : 'Your note is kept with the capstone and shown to the learner.'}
        confirmText="Confirm"
        cancelText="Cancel"
        isLoading={busy}
        onConfirm={confirm}
        onCancel={() => setConfirming(false)}
        onClose={() => setConfirming(false)}
      />
      <CustomModal visible={notice !== null} type="info" title="Capstone" message={notice ?? ''} confirmText="OK" onConfirm={() => setNotice(null)} onClose={() => setNotice(null)} />
    </SafeAreaView>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  column: { padding: ELEARNING_GUTTER, gap: 12, paddingBottom: 48 },
  card: { gap: 8, padding: 14, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  choice: { gap: 6, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  heading: { color: colors.text, fontSize: 18, fontWeight: '800' },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  body: { color: colors.text, fontSize: 14, lineHeight: 20 },
  muted: { color: colors.mutedText, fontSize: 13, lineHeight: 18 },
  label: { color: colors.text, fontSize: 13, fontWeight: '700' },
  warning: { color: colors.warningText, backgroundColor: colors.warningSurface, fontSize: 13, lineHeight: 18, padding: 10, borderRadius: 12 },
  error: { color: colors.destructiveText, fontSize: 13, lineHeight: 18 },
  empty: { color: colors.mutedText, fontSize: 14, lineHeight: 20, padding: 14, borderRadius: 14, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  row: { flexDirection: 'row', gap: 8 },
  flex: { flex: 1 },
  input: { minHeight: 80, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12, color: colors.text, backgroundColor: colors.control, fontSize: 15, textAlignVertical: 'top' },
});
