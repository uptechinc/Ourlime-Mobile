import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { History } from 'lucide-react-native';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { courseService } from '@/lib/services/CourseService';
import { versionReasonLabel, versionUpdateText } from '@/lib/services/LearningDepthRules';
import type { Course, CourseVersionHistory, Enrollment } from '@/lib/types/course';

type CourseVersionNoticeProps = { course: Pick<Course, 'id' | 'version' | 'versionChangeNote'>; enrollment: Pick<Enrollment, 'courseVersion'> };

const formatDay = (iso: string | null): string => (iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/**
 * For an enrolled learner: the latest correction note ("Updated <date>: <note>"), the version they enrolled on and the
 * course's version history (manageLearning course_versions). Courses still on their first version show nothing.
 */
export default function CourseVersionNotice({ course, enrollment }: CourseVersionNoticeProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [history, setHistory] = useState<CourseVersionHistory | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const current = course.version ?? 1;
  const relevant = current > 1 || Boolean(course.versionChangeNote);

  useEffect(() => {
    if (!relevant) return;
    let active = true;
    courseService.getCourseVersions(course.id)
      .then((result) => { if (active) setHistory(result); })
      .catch((error: unknown) => {
        console.warn('[CourseVersionNotice] Error:', error instanceof Error ? error.message : 'Unknown error');
        if (active) setFailed(true);
      });
    return () => { active = false; };
  }, [course.id, relevant]);

  if (!relevant) return null;
  const latest = history?.currentVersion ?? current;
  const enrolled = history?.enrolledVersion ?? enrollment.courseVersion ?? 1;
  const update = history ? versionUpdateText(history) : course.versionChangeNote ? `Updated: ${course.versionChangeNote}` : '';

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <History size={16} color={colors.accentText} />
        <Text accessibilityRole="header" style={styles.title}>Course version {latest}</Text>
      </View>
      {update ? <Text style={styles.text}>{update}</Text> : null}
      <Text style={styles.muted}>
        {enrolled === latest ? 'You enrolled on this version.' : `You enrolled on version ${enrolled}. Your completed lessons are kept; progress counts the lessons the course has now.`}
      </Text>
      {failed ? <Text style={styles.muted}>The full version history could not load.</Text> : null}
      {history && history.versions.length > 0 ? (
        <>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen((value) => !value)} style={styles.toggle}>
            <Text style={styles.toggleText}>{open ? 'Hide version history' : 'Show version history'}</Text>
          </Pressable>
          {open ? history.versions.map((version) => (
            <View key={version.version} style={styles.version}>
              <Text style={styles.versionTitle}>
                Version {version.version} · {versionReasonLabel(version.reason)}{version.publishedAt ? ` · ${formatDay(version.publishedAt)}` : ''}{version.version === enrolled ? ' (you enrolled on this one)' : ''}
              </Text>
              {version.changeNote ? <Text style={styles.text}>{version.changeNote}</Text> : null}
            </View>
          )) : null}
        </>
      ) : null}
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { padding: 16, gap: 6, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { color: colors.text, fontSize: 15, fontWeight: '800' },
  text: { color: colors.text, fontSize: 14, lineHeight: 20 },
  muted: { color: colors.mutedText, fontSize: 12, lineHeight: 18 },
  toggle: { minHeight: 44, justifyContent: 'center' },
  toggleText: { color: colors.accentText, fontSize: 14, fontWeight: '700' },
  version: { gap: 2, padding: 10, borderRadius: 12, backgroundColor: colors.canvas },
  versionTitle: { color: colors.text, fontSize: 13, fontWeight: '700' },
});
