import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { Award, CheckCircle2 } from 'lucide-react-native';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { Skeleton } from '@/components/ui/Skeleton';
import { ELearningButton, ELearningEmptyState, ELearningHeader, ELEARNING_GUTTER, StatusPill } from '@/components/eLearning/ELearningParts';
import { FieldMessage, FormField } from '@/components/eLearning/instructor/InstructorForm';
import ScheduleSheet from '@/components/eLearning/schedule/ScheduleSheet';
import { certificateEventText, formatCertificateDate } from '@/lib/services/LearningDepthRules';
import { learningDepthService } from '@/lib/services/LearningDepthService';
import { serverMessage } from '@/lib/services/TeachingWorkflowService';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { READABLE_COLUMN_WIDTH } from '@/lib/helpers/responsiveLayout';
import type { CertificateEvent, CourseCertificate } from '@/lib/types/course';

type ActionKind = 'revoke' | 'reinstate' | 'correct';
type IssuerAction = { kind: ActionKind; certificate: CourseCertificate };
type Stage = 'idle' | 'saving' | 'done';
type HistoryState = { id: string; events: CertificateEvent[] | null; error: string | null };

const REASON_MAX = 1000;
const FACT_MAX = 200;
const ACTION_COPY: Record<ActionKind, { title: string; confirm: string; done: string; doneText: string }> = {
  revoke: { title: 'Revoke this certificate?', confirm: 'Revoke', done: 'Certificate revoked', doneText: 'The public check now shows it as revoked. The learner sees your reason.' },
  reinstate: { title: 'Reinstate this certificate?', confirm: 'Reinstate', done: 'Certificate reinstated', doneText: "The change is saved and kept in the certificate's history." },
  correct: { title: 'Correct this certificate', confirm: 'Save correction', done: 'Certificate corrected', doneText: "The change is saved and kept in the certificate's history." },
};

/**
 * The certificates Ourlime issued for one course, for its instructor or an administrator (web CourseCertificatesPanel):
 * who earned one, its status, and revoke, reinstate or correct with a reason. The server checks the role and keeps
 * every change in the certificate's history; the learner sees the reason, the public check only the status and date.
 */
export default function CourseCertificatesScreen() {
  const router = useRouter();
  const { courseId, title } = useLocalSearchParams<{ courseId: string; title?: string }>();
  const id = typeof courseId === 'string' ? courseId : '';
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [certificates, setCertificates] = useState<CourseCertificate[]>([]);
  const [isTruncated, setIsTruncated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryState | null>(null);
  const [action, setAction] = useState<IssuerAction | null>(null);
  const [stage, setStage] = useState<Stage>('idle');
  const [reason, setReason] = useState('');
  const [correctedTitle, setCorrectedTitle] = useState('');
  const [correctedInstructor, setCorrectedInstructor] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const result = await learningDepthService.getCourseCertificates(id);
      setCertificates(result.certificates);
      setIsTruncated(result.truncated);
    } catch (error: unknown) {
      console.error('[CourseCertificatesScreen.load] Error:', error instanceof Error ? error.message : 'Unknown error');
      setLoadError(serverMessage(error, 'Certificates could not load. Check your connection and try again.'));
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  const handleOpen = (next: IssuerAction) => {
    setAction(next);
    setStage('idle');
    setReason('');
    setCorrectedTitle(next.certificate.courseTitle);
    setCorrectedInstructor(next.certificate.instructorName);
    setActionError(null);
  };
  const handleClose = () => { if (stage !== 'saving') setAction(null); };

  const handleConfirm = async () => {
    if (!action) return;
    const { kind, certificate } = action;
    if (!reason.trim()) { setActionError('Give a reason. The learner sees it; the public check does not.'); return; }
    const correction = {
      ...(correctedTitle.trim() !== certificate.courseTitle ? { courseTitle: correctedTitle.trim() } : {}),
      ...(correctedInstructor.trim() !== certificate.instructorName ? { instructorName: correctedInstructor.trim() } : {}),
    };
    if (kind === 'correct' && Object.keys(correction).length === 0) { setActionError('Change the course title or the instructor name first.'); return; }
    if (kind === 'correct' && Object.values(correction).some((value) => !value)) { setActionError('The course title and the instructor name cannot be empty.'); return; }
    setStage('saving');
    setActionError(null);
    try {
      const updated = kind === 'correct'
        ? await learningDepthService.correctCertificate(certificate.id, reason.trim(), correction)
        : await learningDepthService.setCertificateStatus(certificate.id, kind, reason.trim());
      setCertificates((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)));
      // The open history no longer has the newest entry; it loads again when asked for.
      setHistory((current) => (current?.id === updated.id ? null : current));
      setStage('done');
    } catch (error: unknown) {
      console.error('[CourseCertificatesScreen.handleConfirm] Error:', error instanceof Error ? error.message : 'Unknown error');
      setActionError(serverMessage(error, 'That change could not be saved. Please try again.'));
      setStage('idle');
    }
  };

  const handleToggleHistory = async (certificateId: string) => {
    if (history?.id === certificateId) { setHistory(null); return; }
    setHistory({ id: certificateId, events: null, error: null });
    try {
      const events = await learningDepthService.getCertificateHistory(certificateId);
      setHistory((current) => (current?.id === certificateId ? { id: certificateId, events, error: null } : current));
    } catch (error: unknown) {
      console.error('[CourseCertificatesScreen.handleToggleHistory] Error:', error instanceof Error ? error.message : 'Unknown error');
      setHistory((current) => (current?.id === certificateId ? { id: certificateId, events: null, error: serverMessage(error, 'The history could not load.') } : current));
    }
  };

  const copy = action ? ACTION_COPY[action.kind] : null;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <ELearningHeader title="Certificates" subtitle={typeof title === 'string' && title ? title : 'Your course'} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => { setIsRefreshing(true); void load(); }} tintColor={colors.accent} />}>
        {isLoading ? [0, 1, 2].map((index) => (
          <View key={index} style={styles.card}>
            <Skeleton width="50%" height={16} borderRadius={8} />
            <Skeleton width="80%" height={12} borderRadius={6} />
            <Skeleton width="100%" height={48} borderRadius={12} />
          </View>
        )) : loadError ? (
          <ELearningEmptyState icon={<Award size={40} color={colors.mutedText} />} title="Certificates unavailable" hint={loadError} actionLabel="Try again" onAction={() => { setIsLoading(true); void load(); }} />
        ) : certificates.length === 0 ? (
          <ELearningEmptyState icon={<Award size={40} color={colors.mutedText} />} title="No certificates yet" hint="Ourlime issues one when a learner meets every completion rule of this course." />
        ) : certificates.map((certificate) => {
          const isRevoked = certificate.status === 'revoked';
          const openHistory = history?.id === certificate.id ? history : null;
          return (
            <View key={certificate.id} style={styles.card}>
              <View style={styles.head}>
                <Award size={18} color={colors.warningText} />
                <Text style={styles.name} numberOfLines={2}>{certificate.holderName}</Text>
                <StatusPill label={isRevoked ? 'Revoked' : 'Valid'} tone={isRevoked ? 'danger' : 'success'} />
              </View>
              <Text style={styles.muted}>
                {[`Issued ${formatCertificateDate(certificate.issuedAt)}`, `version ${certificate.courseVersion}`, certificate.correctedAt ? `corrected ${formatCertificateDate(certificate.correctedAt)}` : '', certificate.code].filter(Boolean).join(' · ')}
              </Text>
              {isRevoked && certificate.statusReason ? <Text style={styles.reason}>Reason: {certificate.statusReason}</Text> : null}
              <View style={styles.actions}>
                {isRevoked
                  ? <ELearningButton label="Reinstate" variant="secondary" accessibilityLabel={`Reinstate the certificate of ${certificate.holderName}`} onPress={() => handleOpen({ kind: 'reinstate', certificate })} style={styles.action} />
                  : <ELearningButton label="Revoke" variant="danger" accessibilityLabel={`Revoke the certificate of ${certificate.holderName}`} onPress={() => handleOpen({ kind: 'revoke', certificate })} style={styles.action} />}
                <ELearningButton label="Correct" variant="secondary" accessibilityLabel={`Correct the certificate of ${certificate.holderName}`} onPress={() => handleOpen({ kind: 'correct', certificate })} style={styles.action} />
                <ELearningButton label={openHistory ? 'Hide history' : 'History'} variant="secondary" onPress={() => void handleToggleHistory(certificate.id)} style={styles.action} />
                <ELearningButton label="Public check" variant="secondary" onPress={() => router.push(`/eLearning/certificates/${encodeURIComponent(certificate.code)}` as Href)} style={styles.action} />
              </View>
              {openHistory ? (
                <View accessibilityLiveRegion="polite" style={styles.history}>
                  {openHistory.error ? <FieldMessage error={openHistory.error} /> : !openHistory.events ? <ActivityIndicator accessibilityLabel="Loading the history" color={colors.accent} /> : openHistory.events.length === 0 ? (
                    <Text style={styles.muted}>No history recorded.</Text>
                  ) : openHistory.events.map((event) => <Text key={event.id} style={styles.event}>{certificateEventText(event)}</Text>)}
                </View>
              ) : null}
            </View>
          );
        })}
        {isTruncated && !loadError ? <Text style={styles.muted}>Showing the 200 most recent certificates.</Text> : null}
        <CopyrightFooter />
      </ScrollView>

      <ScheduleSheet
        visible={action !== null}
        title={copy ? (stage === 'done' ? copy.done : copy.title) : ''}
        description={action && stage === 'idle' ? `${action.certificate.holderName} · ${action.certificate.courseTitle} · ${action.certificate.code}` : undefined}
        onClose={handleClose}
        footer={stage === 'idle' ? <>
          <ELearningButton label="Cancel" variant="secondary" onPress={handleClose} />
          <ELearningButton label={copy?.confirm ?? 'Save'} variant={action?.kind === 'revoke' ? 'danger' : 'primary'} onPress={() => void handleConfirm()} />
        </> : stage === 'done' ? <ELearningButton label="Close" onPress={handleClose} /> : null}
      >
        {stage === 'idle' ? (
          <>
            {action?.kind === 'correct' ? <>
              <FormField label="Course title on the certificate" hideOptional value={correctedTitle} onChange={setCorrectedTitle} maxLength={FACT_MAX} />
              <FormField label="Instructor name on the certificate" hideOptional value={correctedInstructor} onChange={setCorrectedInstructor} maxLength={FACT_MAX} />
            </> : null}
            <FormField label="Reason" required multiline value={reason} onChange={setReason} maxLength={REASON_MAX} hint="Kept in the history and shown to the learner, never on the public check." />
            <FieldMessage error={actionError ?? undefined} />
          </>
        ) : stage === 'saving' ? (
          <View accessibilityLiveRegion="polite" style={styles.center}>
            <ActivityIndicator size="large" color={colors.accent} />
            <Text style={styles.muted}>Saving the change and its history.</Text>
          </View>
        ) : (
          <View accessibilityLiveRegion="polite" style={styles.center}>
            <CheckCircle2 size={36} color={colors.successText} />
            <Text style={[styles.event, styles.centerText]}>{copy?.doneText}</Text>
          </View>
        )}
      </ScheduleSheet>
    </SafeAreaView>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  scroll: { width: '100%', maxWidth: READABLE_COLUMN_WIDTH, alignSelf: 'center', padding: ELEARNING_GUTTER, paddingBottom: 40, gap: 12 },
  card: { padding: 14, gap: 10, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, minWidth: 0, color: colors.text, fontSize: 15, fontWeight: '700' },
  muted: { color: colors.mutedText, fontSize: 13, lineHeight: 18 },
  reason: { color: colors.destructiveText, fontSize: 13, lineHeight: 18, padding: 10, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.destructiveSurface },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  action: { flexGrow: 1, flexBasis: '45%' },
  history: { gap: 6, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: colors.border },
  event: { color: colors.secondaryText, fontSize: 13, lineHeight: 19 },
  center: { alignItems: 'center', gap: 12, paddingVertical: 20 },
  centerText: { textAlign: 'center' },
});
