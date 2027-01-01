import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import { BookOpen, ChevronRight, FileText, HelpCircle, Pencil, PlayCircle } from 'lucide-react-native';
import CustomModal from '@/components/ui/CustomModal';
import { LessonEditor, ModuleEditor } from '@/components/eLearning/instructor/CourseContentEditors';
import { ELearningEmptyState, ELearningHeader, ELEARNING_GUTTER } from '@/components/eLearning/ELearningParts';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useAppData } from '@/lib/contexts/AppDataContext';
import { instructorService } from '@/lib/services/InstructorService';
import type { EditorCourse, EditorLesson, EditorModule } from '@/lib/types/courseEditor';
import { useContentWidth } from '@/lib/hooks/useContentWidth';

const CONTENT_MAX_WIDTH = 860;
const RIPPLE = { color: 'rgba(15,23,42,0.12)' };
const STATUS_LABEL: Record<string, string> = { draft: 'Draft', pending_review: 'Waiting for review', published: 'Published', archived: 'Archived', declined: 'Changes requested' };

type Selection = { kind: 'module' | 'lesson'; id: string } | null;

const lessonKind = (lesson: EditorLesson): string => {
  if (lesson.type === 'quiz') return `Quiz · ${lesson.questions.length} question${lesson.questions.length === 1 ? '' : 's'}`;
  if (lesson.type === 'text') return 'Reading';
  if (lesson.type === 'video') return 'Video';
  if (lesson.type === 'assignment') return 'Assignment';
  return 'Resource';
};

/**
 * The course owner's editor (the website's /eLearning/instructor/courses/[courseId]/edit): the outline of modules and
 * lessons, and one module or lesson open at a time to review and change. Saves go through manageLearning
 * (editor_save_lesson / editor_save_module), which checks ownership and refuses a save based on an older version.
 */
export default function CourseEditorScreen() {
  const { courseId, title: titleParam } = useLocalSearchParams<{ courseId: string; title?: string }>();
  const id = typeof courseId === 'string' ? courseId : '';
  const router = useRouter();
  const navigation = useNavigation();
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { activeUserId } = useAppData();
  const width = useContentWidth();
  const columnWidth = Math.min(width, CONTENT_MAX_WIDTH);

  const [data, setData] = useState<EditorCourse | null>(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [selection, setSelection] = useState<Selection>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [isLeaveVisible, setIsLeaveVisible] = useState(false);
  const pendingLeaveRef = useRef<(() => void) | null>(null);

  const load = useCallback(async () => {
    if (!id) { setError('This course could not be found.'); setIsLoading(false); return; }
    try {
      setError('');
      setData(await instructorService.loadCourseEditor(id));
    } catch (loadError: unknown) {
      console.warn('[CourseEditorScreen.load] Error:', loadError instanceof Error ? loadError.message : 'Unknown error');
      setError(loadError instanceof Error && loadError.message ? loadError.message : 'The course could not be opened for editing.');
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [id]);

  useEffect(() => { setData(null); setSelection(null); setIsLoading(true); void load(); }, [load, activeUserId]);

  const reload = useCallback(() => { setIsDirty(false); setIsLoading(true); void load(); }, [load]);

  // Back from an open lesson or module returns to the outline; with unsaved changes it asks first.
  const selectionRef = useRef<Selection>(null);
  selectionRef.current = selection;
  const dirtyRef = useRef(false);
  dirtyRef.current = isDirty;
  useEffect(() => navigation.addListener('beforeRemove', (event) => {
    if (!selectionRef.current) return;
    event.preventDefault();
    if (!dirtyRef.current) { setSelection(null); return; }
    pendingLeaveRef.current = () => { setIsDirty(false); setSelection(null); };
    setIsLeaveVisible(true);
  }), [navigation]);

  const lessons = useMemo(() => data?.modules.flatMap((courseModule) => courseModule.lessons) ?? [], [data]);
  const selectedLesson = selection?.kind === 'lesson' ? lessons.find((lesson) => lesson.id === selection.id) ?? null : null;
  const selectedModule = selection?.kind === 'module' ? data?.modules.find((courseModule) => courseModule.id === selection.id) ?? null : null;
  const isLive = data?.course.status === 'published' || data?.course.status === 'archived';
  const savedNotice = isLive
    ? 'Saved. Learners see this change now. When you finish a round of changes, add a correction note under Versions on the course screen.'
    : 'Saved.';

  const replaceLesson = useCallback((next: EditorLesson) => {
    setData((current) => current && ({
      ...current,
      modules: current.modules.map((courseModule) => ({ ...courseModule, lessons: courseModule.lessons.map((lesson) => (lesson.id === next.id ? next : lesson)) })),
    }));
  }, []);
  const replaceModule = useCallback((next: EditorModule) => {
    setData((current) => current && ({ ...current, modules: current.modules.map((courseModule) => (courseModule.id === next.id ? { ...next, lessons: courseModule.lessons } : courseModule)) }));
  }, []);
  const handleDirtyChange = useCallback((dirty: boolean) => setIsDirty(dirty), []);

  const courseTitle = data?.course.title || (typeof titleParam === 'string' ? titleParam : '') || 'Edit course';
  const headerTitle = selectedLesson ? selectedLesson.title : selectedModule ? selectedModule.title : courseTitle;
  const headerSubtitle = selectedLesson ? (selectedLesson.type === 'quiz' ? 'Edit quiz' : 'Edit lesson') : selectedModule ? 'Edit module' : 'Edit course';

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <ELearningHeader title={headerTitle} subtitle={headerSubtitle} onBack={() => router.back()} />
      {isLoading ? (
        <View style={styles.centerFill}><Text style={styles.muted}>Opening the course…</Text></View>
      ) : !data ? (
        <View style={styles.centerFill}>
          <ELearningEmptyState icon={<BookOpen size={40} color={colors.mutedText} />} title="This course can't be edited here" hint={error || 'The course could not be opened for editing.'}
            actionLabel="Try again" onAction={reload} secondaryActionLabel="Go back" onSecondaryAction={() => router.back()} />
        </View>
      ) : selectedLesson ? (
        <LessonEditor key={`${selectedLesson.id}:${selectedLesson.revision}`} courseId={id} lesson={selectedLesson} savedNotice={savedNotice} width={columnWidth}
          onSaved={replaceLesson} onDirtyChange={handleDirtyChange} onReload={reload} />
      ) : selectedModule ? (
        <ModuleEditor key={`${selectedModule.id}:${selectedModule.revision}`} courseId={id} courseModule={selectedModule} savedNotice={savedNotice} width={columnWidth}
          onSaved={replaceModule} onDirtyChange={handleDirtyChange} onReload={reload} />
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => { setIsRefreshing(true); void load(); }} tintColor={colors.accent} />}>
          <View style={[styles.column, { width: columnWidth }]}>
            <View style={styles.heading}>
              <Text accessibilityRole="header" style={styles.title}>{data.course.title}</Text>
              <Text style={styles.muted}>{STATUS_LABEL[data.course.status] ?? data.course.status} · {data.modules.length} module{data.modules.length === 1 ? '' : 's'} · {lessons.length} lesson{lessons.length === 1 ? '' : 's'}</Text>
            </View>
            <Text style={isLive ? styles.liveNote : styles.note}>
              {isLive
                ? 'This course is live: saved changes show to learners straight away. Tap a module or lesson to review and change it.'
                : 'This course is not published, so learners can’t see it. Tap a module or lesson to review it, and save any changes as you go.'}
            </Text>
            {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
            {data.truncated ? <Text style={styles.warning}>This course is very large; only the first 200 modules and 400 lessons are shown.</Text> : null}
            {data.modules.length === 0 ? <Text style={styles.muted}>This course has no modules yet.</Text> : null}
            {data.modules.map((courseModule, moduleIndex) => (
              <View key={courseModule.id} style={styles.card}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Edit module ${moduleIndex + 1}: ${courseModule.title}`} onPress={() => setSelection({ kind: 'module', id: courseModule.id })}
                  android_ripple={RIPPLE} style={styles.moduleRow}>
                  <View style={styles.flexText}>
                    <Text style={styles.eyebrow}>Module {moduleIndex + 1}</Text>
                    <Text style={styles.moduleTitle}>{courseModule.title}</Text>
                  </View>
                  <Pencil size={18} color={colors.mutedText} />
                </Pressable>
                {courseModule.lessons.length === 0 ? <Text style={[styles.muted, styles.lessonPad]}>No lessons.</Text> : null}
                {courseModule.lessons.map((lesson) => (
                  <Pressable key={lesson.id} accessibilityRole="button" accessibilityLabel={`Edit ${lesson.title}, ${lessonKind(lesson)}`} onPress={() => setSelection({ kind: 'lesson', id: lesson.id })}
                    android_ripple={RIPPLE} style={styles.lessonRow}>
                    {lesson.type === 'quiz' ? <HelpCircle size={18} color={colors.icon} /> : lesson.type === 'video' ? <PlayCircle size={18} color={colors.icon} /> : <FileText size={18} color={colors.icon} />}
                    <View style={styles.flexText}>
                      <Text style={styles.lessonTitle} numberOfLines={2}>{lesson.title}</Text>
                      <Text style={styles.muted}>{lessonKind(lesson)}{lesson.answered ? ' · answered by learners' : ''}</Text>
                    </View>
                    <ChevronRight size={18} color={colors.mutedText} />
                  </Pressable>
                ))}
              </View>
            ))}
          </View>
          <CopyrightFooter />
        </ScrollView>
      )}
      <CustomModal
        visible={isLeaveVisible}
        type="warning"
        title="Discard your changes?"
        message="This lesson has changes that are not saved. If you go back now, they will be lost."
        confirmText="Discard"
        cancelText="Keep editing"
        onConfirm={() => { setIsLeaveVisible(false); const leave = pendingLeaveRef.current; pendingLeaveRef.current = null; leave?.(); }}
        onCancel={() => { setIsLeaveVisible(false); pendingLeaveRef.current = null; }}
        onClose={() => { setIsLeaveVisible(false); pendingLeaveRef.current = null; }}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  centerFill: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: ELEARNING_GUTTER },
  scroll: { alignItems: 'center', paddingBottom: 32 },
  column: { padding: ELEARNING_GUTTER, gap: 14 },
  flexText: { flex: 1, minWidth: 0 },
  heading: { gap: 4 },
  title: { color: colors.text, fontSize: 22, fontWeight: '800' },
  muted: { color: colors.mutedText, fontSize: 13 },
  note: { padding: 12, borderRadius: 12, overflow: 'hidden', backgroundColor: colors.control, color: colors.secondaryText, fontSize: 13, lineHeight: 19 },
  liveNote: { padding: 12, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.successBorder, backgroundColor: colors.successSurface, color: colors.successText, fontSize: 13, lineHeight: 19 },
  warning: { color: colors.warningText, fontSize: 13 },
  error: { color: colors.destructiveText, fontSize: 14 },
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  moduleRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  eyebrow: { color: colors.mutedText, fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
  moduleTitle: { color: colors.text, fontSize: 16, fontWeight: '800' },
  lessonRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 8 },
  lessonTitle: { color: colors.text, fontSize: 15, fontWeight: '600' },
  lessonPad: { paddingHorizontal: 14, paddingVertical: 10 },
});
