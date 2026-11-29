import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CalendarClock, ClipboardCheck, KeyRound, Pencil, Trash2, UserPlus } from 'lucide-react-native';
import ScheduleSheet from '@/components/eLearning/schedule/ScheduleSheet';
import DateTimeField from '@/components/ui/DateTimeField';
import CustomModal from '@/components/ui/CustomModal';
import GradeEntryFields, { readGradeEntry, type GradeEntry } from '@/components/eLearning/instructor/GradeEntryFields';
import { ELearningButton, ELearningChip } from '@/components/eLearning/ELearningParts';
import { FieldMessage, FormField } from '@/components/eLearning/instructor/InstructorForm';
import { accommodationSummary, assessmentAccommodationService, readWholeNumber } from '@/lib/services/AssessmentAccommodationService';
import { serverMessage, teachingWorkflowService } from '@/lib/services/TeachingWorkflowService';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import type { RosterLearner } from '@/lib/types/course';
import type { InstructorLesson } from '@/lib/types/instructor';
import type { QuizKeyCorrectionState, StaffAccommodation, StaffAccommodationList } from '@/lib/types/assessmentAccommodations';

type AssessmentAdjustmentsCardProps = {
  courseId: string;
  lesson: InstructorLesson;
  /** The classes an assistant assists (null for the instructor or an administrator). */
  assistantCohortIds: string[] | null;
  /** Called after an observed outcome is recorded so the queue reloads. */
  onRecorded: () => void;
};
type Sheet = { kind: 'accommodation'; editing: StaffAccommodation | null } | { kind: 'observe' } | { kind: 'key' } | null;

const RIPPLE = { color: 'rgba(15,23,42,0.12)' };
const EMPTY_ENTRY: GradeEntry = { score: '', rubric: { levels: {}, feedback: {} }, waive: false };
const MODE_LABELS = { submission: 'Handed-in work', practical: 'Practical (observed)', oral: 'Oral' } as const;

/**
 * Accommodations, practical/oral observed outcomes and quiz answer-key corrections for one quiz or assignment on the
 * grading screen (the website's AssessmentAdjustmentsPanel). The server checks every permission and applies every rule.
 */
export default function AssessmentAdjustmentsCard({ courseId, lesson, assistantCohortIds, onRecorded }: AssessmentAdjustmentsCardProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const isQuiz = lesson.type === 'quiz';
  const isManager = assistantCohortIds === null;
  const [data, setData] = useState<StaffAccommodationList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [learners, setLearners] = useState<RosterLearner[] | null>(null);
  const [learnersError, setLearnersError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const [removing, setRemoving] = useState<StaffAccommodation | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [studentId, setStudentId] = useState('');
  const [dueDate, setDueDate] = useState<Date | null>(null);
  const [closesAt, setClosesAt] = useState<Date | null>(null);
  const [lateDays, setLateDays] = useState('');
  const [minutes, setMinutes] = useState('');
  const [attempts, setAttempts] = useState('');
  const [note, setNote] = useState('');
  const [observedAt, setObservedAt] = useState<Date | null>(null);
  const [observation, setObservation] = useState('');
  const [entry, setEntry] = useState<GradeEntry>(EMPTY_ENTRY);
  const [feedback, setFeedback] = useState('');
  const [keyState, setKeyState] = useState<QuizKeyCorrectionState | null>(null);
  const [keyChoices, setKeyChoices] = useState<{ [questionId: string]: number | null }>({});
  const [reason, setReason] = useState('');
  const [progress, setProgress] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    setData(null);
    assessmentAccommodationService.list(lesson.id)
      .then((loaded) => { if (!cancelled) setData(loaded); })
      .catch((error: unknown) => {
        console.error('[AssessmentAdjustmentsCard.load] Error:', error instanceof Error ? error.message : 'Unknown error');
        if (!cancelled) setLoadError(serverMessage(error, 'Accommodations could not load.'));
      });
    return () => { cancelled = true; };
  }, [lesson.id, reloadKey]);

  const loadLearners = useCallback(async () => {
    if (learners) return;
    setLearnersError(null);
    try {
      const rosters = isManager
        ? [await teachingWorkflowService.getRoster(courseId, null)]
        : await Promise.all((assistantCohortIds ?? []).map((cohortId) => teachingWorkflowService.getRoster(courseId, cohortId)));
      const byId = new Map<string, RosterLearner>();
      rosters.forEach((roster) => roster.learners.forEach((learner) => byId.set(learner.userId, learner)));
      setLearners([...byId.values()].sort((left, right) => left.displayName.localeCompare(right.displayName)));
    } catch (error: unknown) {
      console.error('[AssessmentAdjustmentsCard.loadLearners] Error:', error instanceof Error ? error.message : 'Unknown error');
      setLearnersError(serverMessage(error, 'The class list could not load.'));
    }
  }, [learners, isManager, assistantCohortIds, courseId]);

  const open = (next: Exclude<Sheet, null>) => {
    setActionError(null);
    setNotice(null);
    setProgress(null);
    if (next.kind === 'accommodation') {
      const editing = next.editing;
      setStudentId(editing?.studentId ?? '');
      setDueDate(editing?.requestedDueDate ? new Date(editing.requestedDueDate) : null);
      setClosesAt(editing?.requestedQuizClosesAt ? new Date(editing.requestedQuizClosesAt) : null);
      setLateDays(editing && editing.extraLateDays > 0 ? String(editing.extraLateDays) : '');
      setMinutes(editing && editing.quizExtraMinutes > 0 ? String(editing.quizExtraMinutes) : '');
      setAttempts(editing && editing.extraAttempts > 0 ? String(editing.extraAttempts) : '');
      setNote(editing?.note ?? '');
      if (!editing) void loadLearners();
    } else if (next.kind === 'observe') {
      setStudentId('');
      setObservedAt(new Date());
      setObservation('');
      setEntry(EMPTY_ENTRY);
      setFeedback('');
      void loadLearners();
    } else {
      setReason('');
      setKeyState(null);
      assessmentAccommodationService.getKeyCorrections(lesson.id)
        .then((state) => {
          setKeyState(state);
          setKeyChoices(Object.fromEntries(state.questions.map((question) => [question.id, state.key.find((item) => item.id === question.id)?.correctIndex ?? null])));
        })
        .catch((error: unknown) => {
          console.error('[AssessmentAdjustmentsCard.loadKey] Error:', error instanceof Error ? error.message : 'Unknown error');
          setActionError(serverMessage(error, 'The answer key could not load.'));
        });
    }
    setSheet(next);
  };
  const close = () => { if (!isBusy) setSheet(null); };
  const finish = (message: string) => {
    setSheet(null);
    setNotice(message);
    setReloadKey((key) => key + 1);
  };

  const saveAccommodation = async () => {
    if (!studentId) { setActionError('Choose a learner.'); return; }
    const counts = isQuiz ? [readWholeNumber(minutes, 43_200), readWholeNumber(attempts, 100)] : [readWholeNumber(lateDays, 60)];
    if (counts.some((value) => value !== null && Number.isNaN(value))) { setActionError('Use whole numbers within the limits shown.'); return; }
    if (!(isQuiz ? closesAt : dueDate) && counts.every((value) => !value)) { setActionError('Choose at least one adjustment.'); return; }
    setIsBusy(true);
    setActionError(null);
    try {
      await assessmentAccommodationService.set(isQuiz
        ? { lessonId: lesson.id, studentId, quizClosesAt: closesAt?.toISOString() ?? null, quizExtraMinutes: counts[0] ?? 0, extraAttempts: counts[1] ?? 0, note }
        : { lessonId: lesson.id, studentId, dueDate: dueDate?.toISOString() ?? null, extraLateDays: counts[0] ?? 0, note });
      finish('Accommodation saved. The learner sees their adjusted dates.');
    } catch (error: unknown) {
      console.error('[AssessmentAdjustmentsCard.saveAccommodation] Error:', error instanceof Error ? error.message : 'Unknown error');
      setActionError(serverMessage(error, 'The accommodation could not be saved.'));
    } finally {
      setIsBusy(false);
    }
  };

  const removeAccommodation = async () => {
    if (!removing) return;
    setIsBusy(true);
    try {
      await assessmentAccommodationService.clear(lesson.id, removing.studentId);
      setRemoving(null);
      finish('Accommodation removed. The class dates apply again.');
    } catch (error: unknown) {
      console.error('[AssessmentAdjustmentsCard.removeAccommodation] Error:', error instanceof Error ? error.message : 'Unknown error');
      setRemoving(null);
      setNotice(serverMessage(error, 'The accommodation could not be removed.'));
    } finally {
      setIsBusy(false);
    }
  };

  const maximum = lesson.rubric?.totalPoints ?? (lesson.points && lesson.points > 0 ? lesson.points : 100);
  const recordOutcome = async () => {
    if (!studentId) { setActionError('Choose a learner.'); return; }
    if (!observation.trim()) { setActionError('Describe what you observed.'); return; }
    if (!observedAt) { setActionError('Choose when the work was observed.'); return; }
    const hasGrade = lesson.rubric ? Object.keys(entry.rubric.levels).length > 0 : entry.score.trim() !== '';
    const grade = hasGrade ? readGradeEntry(entry, lesson, maximum) : null;
    if (grade && !grade.ok) { setActionError(grade.error); return; }
    setIsBusy(true);
    setActionError(null);
    try {
      await assessmentAccommodationService.recordObservedOutcome({
        lessonId: lesson.id, studentId, observedAt: observedAt.toISOString(), observation,
        ...(grade && grade.ok ? (grade.rubricScores ? { rubricScores: grade.rubricScores } : { score: grade.score }) : {}),
        ...(feedback.trim() ? { feedback: feedback.trim() } : {}),
      });
      onRecorded();
      finish(grade ? 'Outcome recorded and graded.' : 'Outcome recorded. Grade it from the queue when ready.');
    } catch (error: unknown) {
      console.error('[AssessmentAdjustmentsCard.recordOutcome] Error:', error instanceof Error ? error.message : 'Unknown error');
      setActionError(serverMessage(error, 'The outcome could not be recorded.'));
    } finally {
      setIsBusy(false);
    }
  };

  const correctKey = async () => {
    if (!keyState) return;
    const changes = keyState.questions.flatMap((question) => {
      if (question.options.length === 0) return [];
      const current = keyState.key.find((item) => item.id === question.id)?.correctIndex ?? null;
      const next = keyChoices[question.id] ?? null;
      return next === current ? [] : [{ id: question.id, correctIndex: next }];
    });
    const latest = keyState.corrections[0];
    const resumeOnly = changes.length === 0 && latest !== undefined && latest.toVersion === keyState.keyVersion && !latest.rescore.done;
    if (changes.length === 0 && !resumeOnly) { setActionError('Change at least one correct answer.'); return; }
    if (!resumeOnly && !reason.trim()) { setActionError('Explain why the key is changing. Learners see this reason.'); return; }
    setIsBusy(true);
    setActionError(null);
    try {
      if (!resumeOnly) await assessmentAccommodationService.correctKey(lesson.id, changes, reason);
      const total = await assessmentAccommodationService.rescoreAll(lesson.id, (processed, changed) => setProgress(`Re-scored ${processed} attempts (${changed} changed)…`));
      finish(`Answer key corrected. ${total.processed} attempts checked, ${total.changed} scores corrected; original scores are kept.`);
    } catch (error: unknown) {
      console.error('[AssessmentAdjustmentsCard.correctKey] Error:', error instanceof Error ? error.message : 'Unknown error');
      setActionError(serverMessage(error, 'The answer key could not be corrected. Open it again to resume re-scoring.'));
      setKeyState(null);
    } finally {
      setIsBusy(false);
    }
  };

  const mode = data?.assessmentMode ?? 'submission';
  const observed = !isQuiz && (mode === 'practical' || mode === 'oral');
  const learnerPicker = learners === null && !learnersError ? <ActivityIndicator color={colors.accent} accessibilityLabel="Loading the class list" /> : (
    <View style={styles.section}>
      <Text style={styles.label}>Learner</Text>
      {learnersError ? <FieldMessage error={learnersError} /> : learners && learners.length === 0 ? <Text style={styles.muted}>No enrolled learners.</Text> : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
          {(learners ?? []).map((learner) => <ELearningChip key={learner.userId} label={learner.displayName} isSelected={studentId === learner.userId} onPress={() => setStudentId(learner.userId)} />)}
        </ScrollView>
      )}
    </View>
  );

  return (
    <View style={styles.card}>
      <View style={styles.headRow}>
        <CalendarClock size={18} color={colors.text} />
        <Text accessibilityRole="header" style={[styles.label, styles.flex]}>Accommodations{!isQuiz && data ? ` · ${MODE_LABELS[mode]}` : ''}</Text>
      </View>
      <View style={styles.actions}>
        {observed ? <ELearningButton label="Record outcome" variant="secondary" icon={<ClipboardCheck size={16} color={colors.text} />} onPress={() => open({ kind: 'observe' })} /> : null}
        {isQuiz && isManager ? <ELearningButton label="Correct answer key" variant="secondary" icon={<KeyRound size={16} color={colors.text} />} onPress={() => open({ kind: 'key' })} /> : null}
        {data?.canEdit ? <ELearningButton label="Add" variant="secondary" icon={<UserPlus size={16} color={colors.text} />} onPress={() => open({ kind: 'accommodation', editing: null })} /> : null}
      </View>
      {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
      {loadError ? (
        <View style={styles.section}>
          <FieldMessage error={loadError} />
          <ELearningButton label="Try again" variant="secondary" onPress={() => setReloadKey((key) => key + 1)} />
        </View>
      ) : data === null ? <ActivityIndicator color={colors.accent} accessibilityLabel="Loading accommodations" /> : data.accommodations.length === 0 ? (
        <Text style={styles.muted}>No learner has adjusted dates{isQuiz ? ' or extra attempts' : ''} here.</Text>
      ) : data.accommodations.map((item) => (
        <View key={item.studentId} style={styles.row}>
          <View style={styles.flex}>
            <Text style={styles.name} numberOfLines={1}>{item.studentName}</Text>
            <Text style={styles.muted}>{accommodationSummary(item)}</Text>
            {item.note ? <Text style={styles.muted}>Staff note: {item.note}</Text> : null}
          </View>
          {data.canEdit ? (
            <>
              <Pressable accessibilityRole="button" accessibilityLabel={`Change the accommodation for ${item.studentName}`} onPress={() => open({ kind: 'accommodation', editing: item })} android_ripple={RIPPLE} style={styles.iconButton}><Pencil size={18} color={colors.text} /></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove the accommodation for ${item.studentName}`} onPress={() => setRemoving(item)} android_ripple={RIPPLE} style={styles.iconButton}><Trash2 size={18} color={colors.destructiveText} /></Pressable>
            </>
          ) : null}
        </View>
      ))}
      {data && !data.canEdit ? <Text style={styles.muted}>Only the course instructor can change accommodations.</Text> : null}

      <ScheduleSheet
        visible={sheet?.kind === 'accommodation'}
        title={sheet?.kind === 'accommodation' && sheet.editing ? 'Change accommodation' : 'Add accommodation'}
        description={lesson.title}
        onClose={close}
        footer={<>
          <ELearningButton label="Cancel" variant="secondary" isDisabled={isBusy} onPress={close} />
          <ELearningButton label="Save" busyLabel="Saving…" isBusy={isBusy} onPress={() => void saveAccommodation()} />
        </>}
      >
        {sheet?.kind === 'accommodation' && sheet.editing ? <Text style={styles.name}>{sheet.editing.studentName}</Text> : learnerPicker}
        {isQuiz ? (
          <>
            <DateTimeField label="Closing time for this learner (optional)" mode="datetime" value={closesAt} onChange={setClosesAt} onClear={() => setClosesAt(null)} placeholder="As the class" />
            <Text style={styles.muted}>Only a later time than the class&apos;s applies.</Text>
            <FormField label="Extra minutes (optional)" value={minutes} onChange={(value) => setMinutes(value.replace(/[^0-9]/g, ''))} keyboardType="number-pad" maxLength={5} hint="Added to the class closing time when no time is chosen." />
            <FormField label="Extra attempts (optional)" value={attempts} onChange={(value) => setAttempts(value.replace(/[^0-9]/g, ''))} keyboardType="number-pad" maxLength={3} hint="Unlimited quizzes stay unlimited." />
          </>
        ) : (
          <>
            <DateTimeField label="Due date for this learner (optional)" mode="datetime" value={dueDate} onChange={setDueDate} onClear={() => setDueDate(null)} placeholder="As the class" />
            <Text style={styles.muted}>Only a later date than the class&apos;s applies; the late penalty counts from it.</Text>
            <FormField label="Extra late days (optional)" value={lateDays} onChange={(value) => setLateDays(value.replace(/[^0-9]/g, ''))} keyboardType="number-pad" maxLength={2} hint="Late work is accepted for this many days after the due date." />
          </>
        )}
        <FormField label="Staff note (optional)" value={note} onChange={setNote} multiline maxLength={2000} hint="Course staff only; never shown to learners." />
        <FieldMessage error={actionError ?? undefined} />
      </ScheduleSheet>

      <ScheduleSheet
        visible={sheet?.kind === 'observe'}
        title={mode === 'oral' ? 'Record an oral assessment' : 'Record a practical assessment'}
        description={lesson.title}
        onClose={close}
        footer={<>
          <ELearningButton label="Cancel" variant="secondary" isDisabled={isBusy} onPress={close} />
          <ELearningButton label="Record" busyLabel="Recording…" isBusy={isBusy} onPress={() => void recordOutcome()} />
        </>}
      >
        {learnerPicker}
        <DateTimeField label="Observed on" required mode="datetime" value={observedAt} maximumDate={new Date()} onChange={setObservedAt} placeholder="Choose when it was observed" />
        <FormField label="What you observed" required value={observation} onChange={setObservation} multiline maxLength={5000} />
        <Text style={styles.muted}>Grading is optional now: leave the score empty to grade later.</Text>
        <GradeEntryFields lesson={lesson} maximum={maximum} lateDays={0} value={entry} onChange={setEntry} />
        <FormField label="Feedback for the learner (optional)" value={feedback} onChange={setFeedback} multiline maxLength={20000} />
        <FieldMessage error={actionError ?? undefined} />
      </ScheduleSheet>

      <ScheduleSheet
        visible={sheet?.kind === 'key'}
        title="Correct the answer key"
        description={lesson.title}
        onClose={close}
        footer={<>
          <ELearningButton label="Cancel" variant="secondary" isDisabled={isBusy} onPress={close} />
          <ELearningButton label="Correct and re-score" busyLabel="Working…" isBusy={isBusy} isDisabled={!keyState} onPress={() => void correctKey()} />
        </>}
      >
        {!keyState ? (actionError ? null : <ActivityIndicator color={colors.accent} accessibilityLabel="Loading the answer key" />) : (
          <>
            <Text style={styles.muted}>Key version {keyState.keyVersion}. Existing attempts are marked again from what each learner saw, and original scores are kept.</Text>
            {keyState.questions.filter((question) => question.options.length > 0).map((question, index) => (
              <View key={question.id} style={styles.section}>
                <Text style={styles.label}>{index + 1}. {question.title}</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.chips}>
                  {question.options.map((option, optionIndex) => (
                    <ELearningChip key={`${question.id}-${optionIndex}`} label={option} isSelected={keyChoices[question.id] === optionIndex} onPress={() => setKeyChoices((current) => ({ ...current, [question.id]: optionIndex }))} />
                  ))}
                </ScrollView>
              </View>
            ))}
            <FormField label="Reason" required value={reason} onChange={setReason} multiline maxLength={2000} hint="Learners whose score changes see this." />
            {progress ? <Text accessibilityLiveRegion="polite" style={styles.muted}>{progress}</Text> : null}
          </>
        )}
        <FieldMessage error={actionError ?? undefined} />
      </ScheduleSheet>

      <CustomModal
        visible={removing !== null}
        type="warning"
        title="Remove this accommodation?"
        message={removing ? `${removing.studentName} goes back to the class dates and attempts. Work already handed in keeps its lateness.` : ''}
        confirmText="Remove"
        cancelText="Keep"
        isLoading={isBusy}
        onConfirm={() => void removeAccommodation()}
        onClose={() => { if (!isBusy) setRemoving(null); }}
      />
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { padding: 14, gap: 10, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  section: { gap: 6 },
  label: { color: colors.text, fontSize: 14, fontWeight: '800' },
  name: { color: colors.text, fontSize: 14, fontWeight: '700' },
  muted: { color: colors.mutedText, fontSize: 12, lineHeight: 17 },
  notice: { color: colors.successText, fontSize: 13, fontWeight: '700' },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: 8 },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, overflow: 'hidden' },
  chips: { gap: 8, paddingVertical: 2 },
  flex: { flex: 1, minWidth: 0 },
});
