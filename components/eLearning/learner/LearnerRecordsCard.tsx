import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { CloudOff, FileCheck2 } from 'lucide-react-native';
import { Skeleton } from '@/components/ui/Skeleton';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useLearningFeatures } from '@/lib/services/LearningFeatureService';
import {
  CORRECTION_KIND_LABELS,
  CORRECTION_STATUS_LABELS,
  describeRecordValue,
  learningRecordsService,
  recordsErrorMessage,
  type CorrectableRecord,
  type CorrectionRequestInput,
  type MyOfflineCourse,
  type RecordCorrection,
} from '@/lib/services/LearningRecordsService';

type Props = { courses: { id: string; title: string }[] };
const recordKey = (record: CorrectableRecord): string => `${record.kind}:${record.recordId}`;

/**
 * Round 3 learner sections for My learning, each shown only while its server flag is on: asking for a record correction
 * (with the status and the instructor's note), and which files instructors allow offline ("coming soon": this app has no
 * offline download yet).
 */
export default function LearnerRecordsCard({ courses }: Props) {
  const features = useLearningFeatures();
  return (
    <>
      {features.recordCorrections ? <CorrectionsSection courses={courses} /> : null}
      {features.mediaLicences ? <OfflineNotice /> : null}
    </>
  );
}

function OfflineNotice() {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [courses, setCourses] = useState<MyOfflineCourse[] | null>(null);
  useEffect(() => {
    let active = true;
    learningRecordsService.myOfflineMedia()
      .then((loaded) => { if (active) setCourses(loaded); })
      .catch((error: unknown) => console.error('[LearnerRecordsCard.offline] Error:', error instanceof Error ? error.message : 'Unknown error'));
    return () => { active = false; };
  }, []);
  if (!courses || courses.length === 0) return null;
  return (
    <View style={styles.card}>
      <View style={styles.heading}>
        <CloudOff size={18} color={colors.icon} />
        <Text accessibilityRole="header" style={styles.title}>Available offline: coming soon on this device</Text>
      </View>
      <Text style={styles.muted}>Your instructors allow these files offline. Saving them to this device is not available yet, so open them online for now.</Text>
      {courses.map((course) => (
        <Text key={course.courseId} style={styles.body}>
          <Text style={{ fontWeight: '700' }}>{course.courseTitle}: </Text>
          {course.files.map((file) => `${file.title} (${file.durationDays}-day licence, up to ${file.maxDevices} devices)`).join(', ')}
        </Text>
      ))}
    </View>
  );
}

function CorrectionsSection({ courses }: Props) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [expanded, setExpanded] = useState(false);
  const [mine, setMine] = useState<RecordCorrection[] | null>(null);
  const [mineError, setMineError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [courseId, setCourseId] = useState('');
  const [records, setRecords] = useState<CorrectableRecord[] | null>(null);
  const [selected, setSelected] = useState('');
  const [attendance, setAttendance] = useState<'present' | 'absent' | 'excused'>('present');
  const [score, setScore] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!expanded) return;
    let active = true;
    setMineError(null);
    learningRecordsService.myCorrections()
      .then((loaded) => { if (active) setMine(loaded); })
      .catch((error: unknown) => {
        console.error('[LearnerRecordsCard.mine] Error:', error instanceof Error ? error.message : 'Unknown error');
        if (active) setMineError(recordsErrorMessage(error, 'Your correction requests could not load.'));
      });
    return () => { active = false; };
  }, [expanded, reloadKey]);

  useEffect(() => {
    if (!courseId) return;
    let active = true;
    learningRecordsService.correctableRecords(courseId)
      .then((loaded) => { if (active) setRecords(loaded); })
      .catch((error: unknown) => {
        console.error('[LearnerRecordsCard.records] Error:', error instanceof Error ? error.message : 'Unknown error');
        if (active) setMessage({ tone: 'error', text: recordsErrorMessage(error, 'Your records could not load.') });
      });
    return () => { active = false; };
  }, [courseId]);

  const record = records?.find((entry) => recordKey(entry) === selected) ?? null;

  const submit = async (): Promise<void> => {
    if (!record || !reason.trim()) { setMessage({ tone: 'error', text: 'Choose a record and say why it is wrong.' }); return; }
    const input: CorrectionRequestInput = { kind: record.kind, recordId: record.recordId, reason: reason.trim() };
    if (record.kind === 'attendance') input.requestedStatus = attendance;
    if (record.kind === 'progress') input.requestedCompleted = record.current.completed !== true;
    if ((record.kind === 'assignment_grade' || record.kind === 'quiz_attempt') && score.trim() !== '' && Number.isFinite(Number(score))) input.requestedScore = Number(score);
    setBusy(true);
    setMessage(null);
    try {
      await learningRecordsService.requestCorrection(input);
      setMessage({ tone: 'ok', text: 'Request sent. Your instructor will answer here.' });
      setReason('');
      setSelected('');
      setReloadKey((key) => key + 1);
    } catch (error: unknown) {
      console.error('[LearnerRecordsCard.submit] Error:', error instanceof Error ? error.message : 'Unknown error');
      setMessage({ tone: 'error', text: recordsErrorMessage(error, 'The request could not be sent.') });
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async (id: string): Promise<void> => {
    try {
      await learningRecordsService.withdrawCorrection(id);
      setReloadKey((key) => key + 1);
    } catch (error: unknown) {
      console.error('[LearnerRecordsCard.withdraw] Error:', error instanceof Error ? error.message : 'Unknown error');
      setMessage({ tone: 'error', text: recordsErrorMessage(error, 'The request could not be withdrawn.') });
    }
  };

  return (
    <View style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(!expanded)} style={[styles.heading, { minHeight: 44 }]}>
        <FileCheck2 size={18} color={colors.icon} />
        <Text style={styles.title}>Ask to correct a record</Text>
      </Pressable>
      {expanded ? (
        <>
          <Text style={styles.muted}>If an attendance mark, grade, quiz score or lesson completion looks wrong, ask your instructor to check it.</Text>
          <Picker accessibilityLabel="Course" enabled={!busy} selectedValue={courseId} style={{ color: colors.text }} dropdownIconColor={colors.text}
            onValueChange={(value: string) => { setCourseId(value); setRecords(null); setSelected(''); setMessage(null); }}>
            <Picker.Item value="" label="Choose a course" color={colors.text} />
            {courses.map((course) => <Picker.Item key={course.id} value={course.id} label={course.title} color={colors.text} />)}
          </Picker>
          {courseId && !records ? <Skeleton width="100%" height={44} borderRadius={12} /> : null}
          {records ? (
            <Picker accessibilityLabel="Record" enabled={!busy} selectedValue={selected} style={{ color: colors.text }} dropdownIconColor={colors.text} onValueChange={(value: string) => setSelected(value)}>
              <Picker.Item value="" label={records.length ? 'Choose a record' : 'No records to correct'} color={colors.text} />
              {records.map((entry) => (
                <Picker.Item key={recordKey(entry)} value={recordKey(entry)} color={colors.text}
                  label={`${CORRECTION_KIND_LABELS[entry.kind]}: ${entry.title} (${describeRecordValue(entry.kind, entry.current)})`} />
              ))}
            </Picker>
          ) : null}
          {record?.kind === 'attendance' ? (
            <Picker accessibilityLabel="It should be" enabled={!busy} selectedValue={attendance} style={{ color: colors.text }} dropdownIconColor={colors.text}
              onValueChange={(value: 'present' | 'absent' | 'excused') => setAttendance(value)}>
              <Picker.Item value="present" label="Present" color={colors.text} />
              <Picker.Item value="absent" label="Absent" color={colors.text} />
              <Picker.Item value="excused" label="Excused" color={colors.text} />
            </Picker>
          ) : null}
          {record?.kind === 'assignment_grade' || record?.kind === 'quiz_attempt' ? (
            <TextInput accessibilityLabel="Score you expected (optional)" placeholder="Score you expected (optional)" placeholderTextColor={colors.mutedText}
              keyboardType="decimal-pad" value={score} onChangeText={setScore} editable={!busy} style={styles.input} />
          ) : null}
          {record?.kind === 'progress' ? <Text style={styles.body}>You are asking for this lesson to show as {record.current.completed === true ? 'not finished' : 'finished'}.</Text> : null}
          <TextInput accessibilityLabel="Why it is wrong (required)" placeholder="Why it is wrong" placeholderTextColor={colors.mutedText} value={reason} onChangeText={setReason}
            editable={!busy} multiline maxLength={1000} style={[styles.input, { minHeight: 72 }]} />
          <ELearningButton label="Send request" onPress={() => void submit()} isBusy={busy} busyLabel="Sending…" isDisabled={!record} />
          {message ? <Text accessibilityRole={message.tone === 'error' ? 'alert' : undefined} accessibilityLiveRegion="polite" style={message.tone === 'error' ? styles.error : styles.body}>{message.text}</Text> : null}

          <Text accessibilityRole="header" style={[styles.title, { fontSize: 14 }]}>Your requests</Text>
          {!mine && !mineError ? <Skeleton width="100%" height={44} borderRadius={12} /> : null}
          {mineError ? (
            <View style={{ gap: 8 }}>
              <Text accessibilityRole="alert" style={styles.error}>{mineError}</Text>
              <ELearningButton label="Try again" variant="secondary" onPress={() => setReloadKey((key) => key + 1)} />
            </View>
          ) : null}
          {mine && mine.length === 0 ? <Text style={styles.muted}>You have not asked for any corrections.</Text> : null}
          {(mine ?? []).map((correction) => (
            <View key={correction.id} style={styles.row}>
              <Text style={styles.rowTitle}>{correction.courseTitle || 'Course'} · {correction.recordTitle}</Text>
              <Text style={styles.body}>{CORRECTION_KIND_LABELS[correction.kind]}: {describeRecordValue(correction.kind, correction.current)} → {describeRecordValue(correction.kind, correction.requested)}</Text>
              <Text style={styles.rowTitle}>{CORRECTION_STATUS_LABELS[correction.status]}{correction.status === 'approved' && correction.outcome === 'manual' ? ' (your instructor will make the change)' : ''}</Text>
              {correction.decisionNote ? <Text style={styles.muted}>Note: {correction.decisionNote}</Text> : null}
              {correction.status === 'open' ? <ELearningButton label="Withdraw request" variant="secondary" onPress={() => void withdraw(correction.id)} /> : null}
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { gap: 8, padding: 12, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  heading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '800' },
  muted: { color: colors.mutedText, fontSize: 13, lineHeight: 18 },
  body: { color: colors.secondaryText, fontSize: 14, lineHeight: 20 },
  error: { color: colors.destructiveText, fontSize: 13 },
  row: { gap: 6, padding: 10, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  rowTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  input: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, fontSize: 15 },
});
