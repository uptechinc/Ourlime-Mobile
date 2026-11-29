import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CalendarClock } from 'lucide-react-native';
import DateTimeField from '@/components/ui/DateTimeField';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { courseService } from '@/lib/services/CourseService';
import { formatOpensAt } from '@/lib/services/LearningDepthRules';
import type { ContentReleaseTarget, CourseModule } from '@/lib/types/course';

type ContentReleaseCardProps = { courseId: string };
type RowState = { saving: boolean; error: string };

/**
 * Timed release for the course's instructor (web: My courses → Release schedule): when each module or lesson opens for
 * learners, in this device's time zone. Choosing a time saves it; Clear opens it now. The server refuses completion,
 * quiz attempts, hand-ins and files for learners before then; the course's staff are never held back.
 */
export default function ContentReleaseCard({ courseId }: ContentReleaseCardProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [modules, setModules] = useState<CourseModule[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [rows, setRows] = useState<{ [key: string]: RowState }>({});

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      setModules(await courseService.getCourseCurriculum(courseId, 'enrolled'));
    } catch (error: unknown) {
      console.warn('[ContentReleaseCard.load] Error:', error instanceof Error ? error.message : 'Unknown error');
      setLoadFailed(true);
    }
  }, [courseId]);
  useEffect(() => { void load(); }, [load]);

  const handleSave = async (target: ContentReleaseTarget, targetId: string, date: Date | null) => {
    const key = `${target}:${targetId}`;
    setRows((current) => ({ ...current, [key]: { saving: true, error: '' } }));
    try {
      const saved = await courseService.setContentRelease(courseId, target, targetId, date ? date.toISOString() : null);
      setModules((current) => (current ?? []).map((entry) => {
        if (target === 'module') return entry.id === targetId ? { ...entry, availableFrom: saved ?? undefined } : entry;
        return { ...entry, lessons: (entry.lessons ?? []).map((lesson) => (lesson.id === targetId ? { ...lesson, availableFrom: saved ?? undefined } : lesson)) };
      }));
      setRows((current) => ({ ...current, [key]: { saving: false, error: '' } }));
    } catch (error: unknown) {
      console.error('[ContentReleaseCard.handleSave] Error:', error instanceof Error ? error.message : 'Unknown error');
      setRows((current) => ({ ...current, [key]: { saving: false, error: error instanceof Error ? error.message : 'The opening time could not be saved.' } }));
    }
  };

  const renderRow = (target: ContentReleaseTarget, targetId: string, title: string, availableFrom: string | undefined) => {
    const state = rows[`${target}:${targetId}`];
    const value = availableFrom ? new Date(availableFrom) : null;
    return (
      <View key={`${target}:${targetId}`} style={[styles.rowBlock, target === 'lesson' && styles.indent]}>
        <DateTimeField label={title} mode="datetime" value={value} placeholder="Open now" disabled={state?.saving === true}
          onChange={(date) => void handleSave(target, targetId, date)} onClear={value ? () => void handleSave(target, targetId, null) : undefined} />
        <Text accessibilityLiveRegion="polite" style={state?.error ? styles.error : styles.muted}>
          {state?.saving ? 'Saving…' : state?.error ? state.error : value ? formatOpensAt(value) : 'Open now'}
        </Text>
      </View>
    );
  };

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <CalendarClock size={18} color={colors.icon} />
        <Text accessibilityRole="header" style={styles.title}>Release schedule</Text>
      </View>
      <Text style={styles.muted}>Learners see “Opens …” until then; you and your assistants always have access.</Text>
      {loadFailed ? (
        <ELearningButton label="Try again" variant="secondary" accessibilityLabel="Load the course outline again" onPress={() => void load()} />
      ) : !modules ? (
        <Text style={styles.muted}>Loading the outline…</Text>
      ) : modules.length === 0 ? (
        <Text style={styles.muted}>This course has no published modules to schedule.</Text>
      ) : modules.map((entry) => (
        <View key={entry.id} style={styles.module}>
          {renderRow('module', entry.id, `Module: ${entry.title}`, entry.availableFrom)}
          {(entry.lessons ?? []).map((lesson) => renderRow('lesson', lesson.id, lesson.title, lesson.availableFrom))}
        </View>
      ))}
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { padding: 16, gap: 10, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { color: colors.text, fontSize: 16, fontWeight: '800' },
  muted: { color: colors.mutedText, fontSize: 12, lineHeight: 18 },
  error: { color: colors.destructiveText, fontSize: 12, lineHeight: 18 },
  module: { gap: 8, padding: 10, borderRadius: 12, backgroundColor: colors.canvas },
  rowBlock: { gap: 2 },
  indent: { paddingLeft: 12 },
});
