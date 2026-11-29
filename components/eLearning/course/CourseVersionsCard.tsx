import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { History } from 'lucide-react-native';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { courseService } from '@/lib/services/CourseService';
import { CHANGE_NOTE_MAX, versionReasonLabel } from '@/lib/services/LearningDepthRules';
import type { CourseVersionHistory } from '@/lib/types/course';

type CourseVersionsCardProps = { courseId: string; courseTitle: string; canCorrect: boolean };

const formatDay = (iso: string | null): string => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/**
 * The instructor's published versions and the correction form (web: My courses → Versions). The note is public:
 * learners see "Updated <date>: <note>" on the course. Live edits (a new quiz, a transcript, an opening time) are
 * recorded for learners this way.
 */
export default function CourseVersionsCard({ courseId, courseTitle, canCorrect }: CourseVersionsCardProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [history, setHistory] = useState<CourseVersionHistory | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [note, setNote] = useState('');
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setHistory(await courseService.getCourseVersions(courseId));
    } catch (error: unknown) {
      console.warn('[CourseVersionsCard.load] Error:', error instanceof Error ? error.message : 'Unknown error');
      setLoadFailed(true);
    }
  }, [courseId]);
  useEffect(() => { void load(); }, [load]);

  const handlePublish = async () => {
    const trimmed = note.trim();
    if (!trimmed || trimmed.length > CHANGE_NOTE_MAX) {
      setMessage({ tone: 'error', text: `Describe what changed for learners (up to ${CHANGE_NOTE_MAX} characters).` });
      return;
    }
    setIsPublishing(true);
    setMessage(null);
    try {
      const version = await courseService.publishCourseCorrection(courseId, trimmed);
      setNote('');
      setMessage({ tone: 'success', text: `Version ${version} of "${courseTitle}" is published.` });
      void load();
    } catch (error: unknown) {
      console.error('[CourseVersionsCard.handlePublish] Error:', error instanceof Error ? error.message : 'Unknown error');
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : 'The correction could not be published.' });
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <History size={18} color={colors.icon} />
        <Text accessibilityRole="header" style={styles.title}>Published versions</Text>
      </View>
      {loadFailed ? (
        <ELearningButton label="Try again" variant="secondary" accessibilityLabel="Load the version history again" onPress={() => void load()} />
      ) : !history ? (
        <Text style={styles.muted}>Loading versions…</Text>
      ) : (
        <>
          <Text style={styles.body}>Learners now study version {history.currentVersion}. Each learner keeps the version they enrolled on in their record.</Text>
          {history.versions.length === 0 ? <Text style={styles.muted}>This course was published before version history was kept.</Text> : history.versions.map((version) => (
            <View key={version.version} style={styles.version}>
              <Text style={styles.versionTitle}>Version {version.version} · {versionReasonLabel(version.reason)}{version.publishedAt ? ` · ${formatDay(version.publishedAt)}` : ''}</Text>
              {version.changeNote ? <Text style={styles.body}>{version.changeNote}</Text> : null}
              <Text style={styles.muted}>{version.lessonCount} lessons, {version.requiredLessonCount} required</Text>
            </View>
          ))}
        </>
      )}
      {canCorrect ? (
        <View style={styles.form}>
          <Text nativeID="correction-note-label" style={styles.label}>Publish a correction</Text>
          <TextInput accessibilityLabel="Correction note for learners" accessibilityLabelledBy="correction-note-label" value={note} onChangeText={setNote}
            maxLength={CHANGE_NOTE_MAX} multiline placeholder="For example: Fixed the broken link in lesson 3." placeholderTextColor={colors.mutedText} style={styles.input} />
          <Text style={styles.muted}>Learners see this note on the course ({note.trim().length}/{CHANGE_NOTE_MAX}). Their progress is kept.</Text>
          {message ? <Text accessibilityLiveRegion="polite" style={message.tone === 'error' ? styles.error : styles.success}>{message.text}</Text> : null}
          <ELearningButton label="Publish new version" isBusy={isPublishing} busyLabel="Publishing…" onPress={() => void handlePublish()} />
        </View>
      ) : <Text style={styles.muted}>Publish the course to record corrections as new versions.</Text>}
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { padding: 16, gap: 10, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: colors.text, fontSize: 16, fontWeight: '800' },
  body: { color: colors.secondaryText, fontSize: 14, lineHeight: 20 },
  muted: { color: colors.mutedText, fontSize: 12, lineHeight: 18 },
  version: { gap: 2, padding: 10, borderRadius: 12, backgroundColor: colors.canvas },
  versionTitle: { color: colors.text, fontSize: 13, fontWeight: '700' },
  form: { gap: 8, paddingTop: 4 },
  label: { color: colors.text, fontSize: 14, fontWeight: '700' },
  input: { minHeight: 88, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, textAlignVertical: 'top' },
  error: { color: colors.destructiveText, fontSize: 13 },
  success: { color: colors.successText, fontSize: 13 },
});
