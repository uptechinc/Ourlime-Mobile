import { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { AlertCircle, Circle, MinusCircle, Plus, Route, ShieldAlert } from 'lucide-react-native';
import CustomModal from '@/components/ui/CustomModal';
import PathFormSheet from '@/components/eLearning/instructor/PathFormSheet';
import { InstructorDashboardSkeleton } from '@/components/eLearning/ELearningSkeletons';
import { ELearningButton, ELearningEmptyState, ELearningHeader, ELEARNING_ACTION_GREEN, ELEARNING_GUTTER, StatusPill } from '@/components/eLearning/ELearningParts';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useAppData } from '@/lib/contexts/AppDataContext';
import { usePageAccess } from '@/lib/contexts/PageAccessContext';
import { courseService } from '@/lib/services/CourseService';
import { instructorService } from '@/lib/services/InstructorService';
import { learningDepthService } from '@/lib/services/LearningDepthService';
import { pathLevelLabel } from '@/lib/services/LearningDepthRules';
import { serverMessage } from '@/lib/services/TeachingWorkflowService';
import { canLearning, learningDenialReason } from '@/lib/utils/learningPermissions';
import type { Course, ManagedLearningPath } from '@/lib/types/course';
import { useContentWidth } from '@/lib/hooks/useContentWidth';

const CONTENT_MAX_WIDTH = 900;

type Gate = 'loading' | 'allowed' | 'denied' | 'error';

/**
 * The website's /eLearning/instructor/paths: learning paths the instructor (or administrator) created, an ordered list of
 * published courses with a title, description and level. Learners find published paths in the catalog with their own
 * progress and next course. Hiding a path takes it out of the catalog; it never touches anyone's enrollments.
 * Who may author is the shared learning permission path.create; the server checks it again on every save.
 */
export default function InstructorPathsScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const width = useContentWidth();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { activeUserId } = useAppData();
  const { authorization, loading: accessLoading } = usePageAccess();
  const [gate, setGate] = useState<Gate>('loading');
  const [deniedReason, setDeniedReason] = useState('');
  const [paths, setPaths] = useState<ManagedLearningPath[]>([]);
  const [catalog, setCatalog] = useState<Course[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [form, setForm] = useState<{ path: ManagedLearningPath | null } | null>(null);
  const [hiding, setHiding] = useState<ManagedLearningPath | null>(null);
  const [isHiding, setIsHiding] = useState(false);

  const load = useCallback(async () => {
    if (accessLoading) return;
    if (!activeUserId) { setGate('denied'); setDeniedReason('Sign in to manage learning paths.'); return; }
    try {
      const application = await instructorService.getApplicationState(activeUserId);
      const actor = { uid: activeUserId, platformAdmin: authorization.isAdmin, verifiedInstructor: application.status === 'verified' };
      if (!canLearning('path.create', actor)) {
        setDeniedReason(learningDenialReason('path.create', actor));
        setGate('denied');
        return;
      }
      const [mine, courses] = await Promise.all([learningDepthService.getMyPaths(), courseService.getCourses()]);
      setPaths(mine);
      setCatalog(courses);
      setGate('allowed');
    } catch (error: unknown) {
      console.error('[InstructorPathsScreen.load] Error:', error instanceof Error ? error.message : 'Unknown error');
      setGate((current) => (current === 'allowed' ? current : 'error'));
      setActionError('Your learning paths could not load. Pull down to try again.');
    } finally {
      setIsRefreshing(false);
    }
  }, [accessLoading, activeUserId, authorization.isAdmin]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const replace = (saved: ManagedLearningPath): void => {
    setPaths((current) => (current.some((entry) => entry.id === saved.id) ? current.map((entry) => (entry.id === saved.id ? saved : entry)) : [saved, ...current]));
  };

  const handleHide = async (): Promise<void> => {
    if (!hiding) return;
    setIsHiding(true);
    setActionError(null);
    try {
      replace(await learningDepthService.archivePath(hiding.id, hiding.status === 'archived'));
      setHiding(null);
    } catch (error: unknown) {
      console.error('[InstructorPathsScreen.handleHide] Error:', error instanceof Error ? error.message : 'Unknown error');
      setHiding(null);
      setActionError(serverMessage(error, 'The path could not be changed. Please try again.'));
    } finally {
      setIsHiding(false);
    }
  };

  const isRestoring = hiding?.status === 'archived';

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <ELearningHeader title="Learning paths" subtitle="Instructor" onBack={() => router.back()} />
      {gate === 'loading' ? (
        <ScrollView contentContainerStyle={styles.scroll}><InstructorDashboardSkeleton /></ScrollView>
      ) : gate === 'denied' ? (
        <View style={styles.centerFill}>
          <ELearningEmptyState
            icon={<ShieldAlert size={40} color={colors.mutedText} />}
            title="Learning paths are for verified instructors"
            hint={`${deniedReason} Once an administrator verifies your instructor profile, you can group published courses into learning paths.`}
            actionLabel="Instructor dashboard"
            onAction={() => router.replace('/eLearning/instructor' as Href)}
          />
        </View>
      ) : gate === 'error' ? (
        <View style={styles.centerFill}>
          <ELearningEmptyState icon={<Route size={40} color={colors.mutedText} />} title="Paths could not load" hint={actionError ?? 'Check your connection and try again.'} actionLabel="Try again" onAction={() => { setGate('loading'); setActionError(null); void load(); }} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => { setIsRefreshing(true); void load(); }} tintColor={colors.accent} />}>
          <View style={[styles.column, { width: Math.min(width, CONTENT_MAX_WIDTH) }]}>
            <Text style={styles.intro}>Put published courses (yours or other instructors’) in a suggested order. Learners see their progress and the next course, with the reason it is next.</Text>
            {actionError ? (
              <View accessibilityRole="alert" style={styles.errorBanner}>
                <AlertCircle size={16} color={colors.destructiveText} />
                <Text style={[styles.errorText, styles.flex]}>{actionError}</Text>
              </View>
            ) : null}
            <View style={styles.headerRow}>
              <Text accessibilityRole="header" style={[styles.sectionTitle, styles.flex]}>My paths</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Create a new learning path" onPress={() => setForm({ path: null })} android_ripple={{ color: 'rgba(255,255,255,0.2)' }} style={styles.createButton}>
                <Plus size={18} color="#ffffff" /><Text numberOfLines={1} style={styles.createText}>New path</Text>
              </Pressable>
            </View>
            {paths.length === 0 ? (
              <ELearningEmptyState
                icon={<Route size={36} color={colors.mutedText} />}
                title="No learning paths yet"
                hint="A path guides learners through courses in order, for example from beginner to advanced."
                actionLabel="Create a path"
                onAction={() => setForm({ path: null })}
              />
            ) : paths.map((path) => (
              <View key={path.id} style={styles.card}>
                <View style={styles.cardTop}>
                  <View style={styles.cardIcon}><Route size={20} color={colors.accentText} /></View>
                  <View style={styles.flex}>
                    {path.status === 'archived' ? <View style={styles.pill}><StatusPill label="Hidden from the catalog" tone="neutral" /></View> : null}
                    <Text accessibilityRole="header" style={styles.cardTitle}>{path.title}</Text>
                    <Text style={styles.muted}>{[pathLevelLabel(path.level), `${path.courses.length} courses`, `By ${path.ownerName}`].join(' · ')}</Text>
                  </View>
                </View>
                {path.description ? <Text style={styles.description} numberOfLines={3}>{path.description}</Text> : null}
                <View accessibilityRole="list" style={styles.steps}>
                  {path.courses.map((course, index) => (
                    <View key={course.courseId} accessible accessibilityLabel={`${index + 1}. ${course.title}${course.available ? '' : ', no longer available'}`} style={styles.step}>
                      {course.available ? <Circle size={16} color={colors.mutedText} /> : <MinusCircle size={16} color={colors.mutedText} />}
                      <Text style={[styles.stepText, !course.available && styles.stepUnavailable]} numberOfLines={2}>{index + 1}. {course.title}{course.available ? '' : ' (no longer available)'}</Text>
                    </View>
                  ))}
                </View>
                <View style={styles.actions}>
                  <ELearningButton label="Edit" accessibilityLabel={`Edit ${path.title}`} variant="secondary" onPress={() => setForm({ path })} style={styles.flex} />
                  <ELearningButton
                    label={path.status === 'archived' ? 'Show in catalog' : 'Hide from catalog'}
                    accessibilityLabel={`${path.status === 'archived' ? 'Show in catalog' : 'Hide from catalog'}: ${path.title}`}
                    variant="secondary"
                    onPress={() => setHiding(path)}
                    style={styles.flex}
                  />
                </View>
              </View>
            ))}
          </View>
          <CopyrightFooter />
        </ScrollView>
      )}
      <PathFormSheet
        visible={form !== null}
        path={form?.path ?? null}
        catalog={catalog}
        onClose={() => setForm(null)}
        onSaved={replace}
      />
      <CustomModal
        visible={hiding !== null}
        type={isRestoring ? 'info' : 'warning'}
        title={isRestoring ? 'Show this path again?' : 'Hide this path?'}
        message={isRestoring ? `"${hiding?.title ?? ''}" will appear in the catalog again.` : `"${hiding?.title ?? ''}" leaves the catalog. Nobody's enrollments or progress change.`}
        confirmText={isRestoring ? 'Show in catalog' : 'Hide path'}
        cancelText="Cancel"
        isLoading={isHiding}
        onConfirm={() => void handleHide()}
        onCancel={() => { if (!isHiding) setHiding(null); }}
        onClose={() => { if (!isHiding) setHiding(null); }}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1, minWidth: 0 },
  centerFill: { flex: 1, justifyContent: 'center' },
  scroll: { alignItems: 'center', paddingBottom: 40 },
  column: { padding: ELEARNING_GUTTER, gap: 16 },
  intro: { color: colors.secondaryText, fontSize: 14, lineHeight: 21 },
  errorBanner: { padding: 12, flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 12, backgroundColor: colors.destructiveSurface },
  errorText: { color: colors.destructiveText, fontSize: 13, lineHeight: 18 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: '800' },
  createButton: { minHeight: 44, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 12, backgroundColor: ELEARNING_ACTION_GREEN, overflow: 'hidden' },
  createText: { color: '#ffffff', fontSize: 14, fontWeight: '700' },
  card: { padding: 14, gap: 10, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  cardTop: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  cardIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.successSurface },
  pill: { flexDirection: 'row', marginBottom: 4 },
  cardTitle: { color: colors.text, fontSize: 16, fontWeight: '800', lineHeight: 21 },
  muted: { color: colors.mutedText, fontSize: 12, lineHeight: 17 },
  description: { color: colors.secondaryText, fontSize: 14, lineHeight: 20 },
  steps: { gap: 6 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  stepText: { flex: 1, minWidth: 0, color: colors.text, fontSize: 14 },
  stepUnavailable: { color: colors.mutedText },
  actions: { flexDirection: 'row', gap: 8 },
});
