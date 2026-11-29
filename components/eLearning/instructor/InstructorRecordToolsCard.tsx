import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { CloudOff, FileCheck2 } from 'lucide-react-native';
import { Skeleton } from '@/components/ui/Skeleton';
import CustomModal from '@/components/ui/CustomModal';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { FormField } from '@/components/eLearning/instructor/InstructorForm';
import ScheduleSheet from '@/components/eLearning/schedule/ScheduleSheet';
import LicenceBlocksSection from '@/components/eLearning/instructor/LicenceBlocksSection';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useLearningFeatures } from '@/lib/services/LearningFeatureService';
import {
  CORRECTION_KIND_LABELS,
  describeRecordValue,
  learningRecordsService,
  OFFLINE_TERMS_DEFAULTS,
  offlineTargetKey,
  recordsErrorMessage,
  type CourseOfflineTerms,
  type OfflineCandidate,
  type OfflineTerms,
  type OfflineTermsInput,
  type RecordCorrection,
} from '@/lib/services/LearningRecordsService';
import {
  LICENCE_LABEL_MAX,
  LICENCE_MAX_DAYS,
  LICENCE_MAX_DEVICES,
  LICENCE_NOTES_MAX,
  offlineTermsChanged,
  offlineTermsDraft,
  parseOfflineTermsDraft,
  type OfflineTermsDraft,
  type OfflineTermsField,
} from '@/lib/services/LearningOwnerToolRules';

type Props = { courseId: string };
type Load<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T };

/**
 * Round 3 instructor tools on the course screen, each shown only while its server flag is on: record correction
 * requests to decide (with a note) and which files learners may keep offline, with licence terms the owner edits
 * (name, notes, devices, days), revocation of a file's issued licences, and blocking single learners (no download yet).
 */
export default function InstructorRecordToolsCard({ courseId }: Props) {
  const features = useLearningFeatures();
  if (!features.recordCorrections && !features.mediaLicences) return null;
  return (
    <>
      {features.recordCorrections ? <CorrectionsSection courseId={courseId} /> : null}
      {features.mediaLicences ? <OfflineSection courseId={courseId} /> : null}
    </>
  );
}

function useLoad<T>(loader: () => Promise<T>, fallback: string): [Load<T>, () => void, (update: (data: T) => T) => void] {
  const [state, setState] = useState<Load<T>>({ status: 'loading' });
  const [key, setKey] = useState(0);
  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    loader()
      .then((data) => { if (active) setState({ status: 'ready', data }); })
      .catch((error: unknown) => {
        console.error('[InstructorRecordToolsCard.load] Error:', error instanceof Error ? error.message : 'Unknown error');
        if (active) setState({ status: 'error', message: recordsErrorMessage(error, fallback) });
      });
    return () => { active = false; };
  }, [key, loader, fallback]);
  const reload = useCallback(() => setKey((value) => value + 1), []);
  const update = useCallback((change: (data: T) => T) => setState((current) => current.status === 'ready' ? { status: 'ready', data: change(current.data) } : current), []);
  return [state, reload, update];
}

function CorrectionsSection({ courseId }: Props) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const loader = useCallback(() => learningRecordsService.courseCorrections(courseId), [courseId]);
  const [state, reload, update] = useLoad(loader, 'Correction requests could not load.');
  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <FileCheck2 size={18} color={colors.icon} />
        <Text accessibilityRole="header" style={styles.title}>Record correction requests</Text>
      </View>
      <Text style={styles.muted}>Learners ask when a mark, grade or completion looks wrong. Approve or decline with a note they will see.</Text>
      {state.status === 'loading' ? <Skeleton width="100%" height={48} borderRadius={12} /> : null}
      {state.status === 'error' ? (
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="alert" style={styles.error}>{state.message}</Text>
          <ELearningButton label="Try again" variant="secondary" onPress={reload} />
        </View>
      ) : null}
      {state.status === 'ready' && state.data.length === 0 ? <Text style={styles.muted}>No requests are waiting.</Text> : null}
      {state.status === 'ready' ? state.data.map((correction) => (
        <CorrectionRow key={correction.id} correction={correction} onDecided={(id) => update((data) => data.filter((entry) => entry.id !== id))} />
      )) : null}
    </View>
  );
}

function CorrectionRow({ correction, onDecided }: { correction: RecordCorrection; onDecided: (id: string) => void }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [note, setNote] = useState('');
  const [score, setScore] = useState(typeof correction.requested.score === 'number' ? String(correction.requested.score) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RecordCorrection | null>(null);
  const isGrade = correction.kind === 'assignment_grade';

  const decide = async (decision: 'approve' | 'decline'): Promise<void> => {
    if (!note.trim()) { setError('Write a note for the learner first.'); return; }
    setBusy(true);
    setError(null);
    try {
      const regrade = decision === 'approve' && isGrade && score.trim() !== '' && Number.isFinite(Number(score)) ? { score: Number(score) } : undefined;
      const updated = await learningRecordsService.decideCorrection(correction.id, decision, note.trim(), regrade);
      setResult(updated);
      if (updated?.outcome !== 'manual') onDecided(correction.id);
    } catch (decideError: unknown) {
      console.error('[CorrectionRow.decide] Error:', decideError instanceof Error ? decideError.message : 'Unknown error');
      setError(recordsErrorMessage(decideError, 'The decision could not be saved.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.row}>
      <Text style={styles.rowTitle}>{correction.learnerName} · {CORRECTION_KIND_LABELS[correction.kind]}</Text>
      <Text style={styles.body}>{correction.recordTitle}: now {describeRecordValue(correction.kind, correction.current)}, asks for {describeRecordValue(correction.kind, correction.requested)}</Text>
      <Text style={styles.muted}>“{correction.reason}”</Text>
      {result ? (
        <Text accessibilityLiveRegion="polite" style={styles.body}>
          {result.status === 'approved' ? 'Approved.' : 'Declined.'} {result.outcome === 'manual' ? `Still to do: ${result.manualAction}` : result.outcome === 'applied' ? 'The record was changed.' : ''}
        </Text>
      ) : (
        <>
          <TextInput accessibilityLabel="Note for the learner (required)" placeholder="Note for the learner" placeholderTextColor={colors.mutedText} value={note} onChangeText={setNote}
            editable={!busy} multiline maxLength={1000} style={[styles.input, { minHeight: 64 }]} />
          {isGrade ? (
            <TextInput accessibilityLabel="New score if approved (optional)" accessibilityHint="Leave empty to regrade later in Grading" placeholder="New score if approved (optional)"
              placeholderTextColor={colors.mutedText} keyboardType="decimal-pad" value={score} onChangeText={setScore} editable={!busy} style={styles.input} />
          ) : null}
          <View style={styles.actions}>
            <ELearningButton label="Approve" onPress={() => void decide('approve')} isBusy={busy} busyLabel="Saving…" />
            <ELearningButton label="Decline" variant="secondary" onPress={() => void decide('decline')} isDisabled={busy} />
          </View>
        </>
      )}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function OfflineSection({ courseId }: Props) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const loader = useCallback(() => learningRecordsService.courseOfflineTerms(courseId), [courseId]);
  const [state, reload, update] = useLoad<CourseOfflineTerms>(loader, 'Offline files could not load.');
  const saved = (terms: OfflineTerms) => update((data) => ({ ...data, terms: [...data.terms.filter((entry) => entry.targetKey !== terms.targetKey), terms] }));
  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <CloudOff size={18} color={colors.icon} />
        <Text accessibilityRole="header" style={styles.title}>Offline files</Text>
      </View>
      <Text style={styles.muted}>Choose files learners may keep on their devices once the app supports it. Each learner gets a licence that expires (1 to {LICENCE_MAX_DAYS} days) on a limited number of devices (1 to {LICENCE_MAX_DEVICES}), and you can revoke it.</Text>
      {state.status === 'loading' ? <Skeleton width="100%" height={48} borderRadius={12} /> : null}
      {state.status === 'error' ? (
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="alert" style={styles.error}>{state.message}</Text>
          <ELearningButton label="Try again" variant="secondary" onPress={reload} />
        </View>
      ) : null}
      {state.status === 'ready' && state.data.candidates.length === 0 ? <Text style={styles.muted}>This course has no files or file lessons yet.</Text> : null}
      {state.status === 'ready' ? state.data.candidates.map((candidate) => (
        <OfflineRow key={offlineTargetKey(candidate.target)} courseId={courseId} candidate={candidate}
          terms={state.data.terms.find((entry) => entry.targetKey === offlineTargetKey(candidate.target)) ?? null} onSaved={saved} />
      )) : null}
      {/* Only managers get candidate files, and only they may list or change blocks. */}
      {state.status === 'ready' && state.data.candidates.length > 0 ? <LicenceBlocksSection courseId={courseId} /> : null}
    </View>
  );
}

type OfflineConfirm = 'withdraw' | 'revoke';

const licenceCount = (count: number): string => `${count} ${count === 1 ? 'licence was' : 'licences were'}`;

function OfflineRow({ courseId, candidate, terms, onSaved }: { courseId: string; candidate: OfflineCandidate; terms: OfflineTerms | null; onSaved: (terms: OfflineTerms) => void }) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState<OfflineConfirm | null>(null);
  const permitted = terms?.permitted === true;
  const current: OfflineTermsInput = terms ? { label: terms.label, notes: terms.notes, maxDevices: terms.maxDevices, durationDays: terms.durationDays } : OFFLINE_TERMS_DEFAULTS;

  const save = async (next: boolean, values: OfflineTermsInput): Promise<boolean> => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await learningRecordsService.setOffline(courseId, candidate.target, next, values);
      onSaved(result.terms);
      if (!next) setNotice(result.revoked > 0 ? `Withdrawn. ${licenceCount(result.revoked)} revoked.` : 'Withdrawn. No licences had been issued.');
      return true;
    } catch (saveError: unknown) {
      console.error('[OfflineRow.save] Error:', saveError instanceof Error ? saveError.message : 'Unknown error');
      setError(recordsErrorMessage(saveError, 'Offline use could not be saved.'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const revoked = await learningRecordsService.revokeFileLicences(courseId, candidate.target);
      setNotice(revoked > 0 ? `${licenceCount(revoked)} revoked. Learners can ask for a new one.` : 'No licences had been issued for this file.');
    } catch (revokeError: unknown) {
      console.error('[OfflineRow.revoke] Error:', revokeError instanceof Error ? revokeError.message : 'Unknown error');
      setError(recordsErrorMessage(revokeError, 'The licences could not be revoked.'));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirm = () => {
    const kind = confirm;
    setConfirm(null);
    if (kind === 'withdraw') void save(false, current);
    else if (kind === 'revoke') void revoke();
  };

  const handleSaveTerms = async (values: OfflineTermsInput): Promise<void> => {
    if (await save(true, values)) {
      setEditing(false);
      setNotice('Licence terms saved. New and renewed licences use them.');
    }
  };

  const devices = terms?.maxDevices ?? OFFLINE_TERMS_DEFAULTS.maxDevices;
  const days = terms?.durationDays ?? OFFLINE_TERMS_DEFAULTS.durationDays;
  const detail = permitted
    ? `Allowed offline: ${terms?.label ?? ''}, up to ${devices} ${devices === 1 ? 'device' : 'devices'}, ${days} ${days === 1 ? 'day' : 'days'} per licence. Turning this off revokes every licence.`
    : `${candidate.target.kind === 'lesson' ? 'Lesson' : 'Resource'} · not allowed offline`;
  return (
    <View style={styles.row}>
      <View style={styles.switchRow}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.rowTitle}>{candidate.title}</Text>
          <Text style={styles.muted}>{detail}</Text>
          {permitted && terms?.notes ? <Text style={styles.muted}>Notes: {terms.notes}</Text> : null}
        </View>
        <Switch accessibilityLabel={`Allow ${candidate.title} offline`} value={permitted} disabled={busy}
          onValueChange={(value) => { if (value) void save(true, current); else setConfirm('withdraw'); }} />
      </View>
      {permitted ? (
        <View style={styles.actions}>
          <ELearningButton label="Edit licence terms" variant="secondary" accessibilityLabel={`Edit licence terms for ${candidate.title}`} isDisabled={busy} onPress={() => { setError(null); setEditing(true); }} />
          <ELearningButton label="Revoke issued licences" variant="secondary" accessibilityLabel={`Revoke issued licences for ${candidate.title}`} isDisabled={busy} onPress={() => setConfirm('revoke')} />
        </View>
      ) : null}
      {notice ? <Text accessibilityLiveRegion="polite" style={styles.body}>{notice}</Text> : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      {editing ? (
        <OfflineTermsSheet title={candidate.title} saved={current} isSaving={busy} error={error}
          onClose={() => { if (!busy) setEditing(false); }} onSave={handleSaveTerms} />
      ) : null}
      <CustomModal
        visible={confirm !== null}
        type="warning"
        title={confirm === 'withdraw' ? 'Stop allowing this file offline?' : 'Revoke the issued licences?'}
        message={confirm === 'withdraw'
          ? `Every licence for "${candidate.title}" is revoked now, and learners cannot ask for a new one until you allow it again.`
          : `Every licence already issued for "${candidate.title}" is revoked. The file stays allowed offline, so learners can ask for a new licence.`}
        confirmText={confirm === 'withdraw' ? 'Stop allowing' : 'Revoke'}
        cancelText="Cancel"
        onConfirm={handleConfirm}
        onCancel={() => setConfirm(null)}
        onClose={() => setConfirm(null)}
      />
    </View>
  );
}

type OfflineTermsSheetProps = {
  title: string;
  saved: OfflineTermsInput;
  isSaving: boolean;
  /** The server's refusal of the last save, shown inside the sheet. */
  error: string | null;
  onClose: () => void;
  onSave: (terms: OfflineTermsInput) => Promise<void>;
};

/** The licence terms for one file: name, notes, devices per learner (1-5) and days per licence (1-30). */
function OfflineTermsSheet({ title, saved, isSaving, error, onClose, onSave }: OfflineTermsSheetProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [draft, setDraft] = useState<OfflineTermsDraft>(() => offlineTermsDraft(saved));
  const [problem, setProblem] = useState<{ field: OfflineTermsField; error: string } | null>(null);
  const change = (field: OfflineTermsField) => (value: string) => {
    setDraft((currentDraft) => ({ ...currentDraft, [field]: value }));
    setProblem((currentProblem) => (currentProblem?.field === field ? null : currentProblem));
  };
  const parsed = parseOfflineTermsDraft(draft);
  const isUnchanged = parsed.ok && !offlineTermsChanged(parsed.terms, saved);
  const handleSave = () => {
    const result = parseOfflineTermsDraft(draft);
    if (!result.ok) { setProblem({ field: result.field, error: result.error }); return; }
    void onSave(result.terms);
  };
  const fieldError = (field: OfflineTermsField): string | undefined => (problem?.field === field ? problem.error : undefined);
  return (
    <ScheduleSheet visible title="Licence terms" description={title} onClose={onClose}
      footer={<>
        <ELearningButton label="Cancel" variant="secondary" isDisabled={isSaving} onPress={onClose} />
        <ELearningButton label="Save terms" isBusy={isSaving} busyLabel="Saving…" isDisabled={isUnchanged} onPress={handleSave} />
      </>}>
      <Text style={styles.muted}>New and renewed licences use these terms. Licences already issued keep their end date.</Text>
      <FormField label="Licence name" value={draft.label} onChange={change('label')} maxLength={LICENCE_LABEL_MAX} hint="Left empty, it is called Course licence." error={fieldError('label')} />
      <FormField label={`Devices per learner (1-${LICENCE_MAX_DEVICES})`} value={draft.maxDevices} onChange={change('maxDevices')} keyboardType="number-pad" maxLength={1} hideOptional error={fieldError('maxDevices')} />
      <FormField label={`Days per licence (1-${LICENCE_MAX_DAYS})`} value={draft.durationDays} onChange={change('durationDays')} keyboardType="number-pad" maxLength={2} hideOptional error={fieldError('durationDays')} />
      <FormField label="Licence notes" value={draft.notes} onChange={change('notes')} multiline maxLength={LICENCE_NOTES_MAX} error={fieldError('notes')} />
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </ScheduleSheet>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { padding: 16, gap: 10, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: colors.text, fontSize: 16, fontWeight: '800' },
  muted: { color: colors.mutedText, fontSize: 13, lineHeight: 18 },
  body: { color: colors.secondaryText, fontSize: 14, lineHeight: 20 },
  error: { color: colors.destructiveText, fontSize: 13 },
  row: { gap: 8, padding: 12, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  rowTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  input: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, fontSize: 15 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
