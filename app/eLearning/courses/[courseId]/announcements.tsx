import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Megaphone } from 'lucide-react-native';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { Skeleton } from '@/components/ui/Skeleton';
import { ELearningEmptyState, ELearningHeader, ELEARNING_GUTTER, StatusPill, formatWhen } from '@/components/eLearning/ELearningParts';
import WorkspaceScreenState from '@/components/eLearning/course/WorkspaceScreenState';
import { courseHref } from '@/components/eLearning/course/workspaceHelpers';
import { useAppData } from '@/lib/contexts/AppDataContext';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { READABLE_COLUMN_WIDTH } from '@/lib/helpers/responsiveLayout';
import { useCourseWorkspace } from '@/lib/hooks/useCourseWorkspace';
import { courseService, isActiveEnrollment } from '@/lib/services/CourseService';
import type { CourseAnnouncement } from '@/lib/types/course';

type AnnouncementsState = { status: 'loading' | 'ready' | 'error'; items: CourseAnnouncement[] };

/** A course's announcements for its learners, newest first with their full text (web /eLearning/courses/[id]/announcements). */
export default function CourseAnnouncementsScreen() {
  const router = useRouter();
  const { courseId } = useLocalSearchParams<{ courseId: string }>();
  const id = typeof courseId === 'string' ? courseId : '';
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { activeUserId } = useAppData();
  const { workspace, loading, error } = useCourseWorkspace(id);
  const canRead = Boolean(workspace) && (isActiveEnrollment(workspace?.enrollment) || (activeUserId !== null && workspace?.course.instructor.id === activeUserId));
  const [state, setState] = useState<AnnouncementsState>({ status: 'loading', items: [] });
  const [isRefreshing, setIsRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const items = await courseService.getCourseAnnouncements(id);
      setState({ status: 'ready', items });
    } catch (loadError: unknown) {
      console.error('[CourseAnnouncementsScreen.load] Error:', loadError instanceof Error ? loadError.message : 'Unknown error');
      // A failed refresh keeps what is already on the screen.
      setState((current) => (current.status === 'ready' && current.items.length > 0 ? current : { status: 'error', items: [] }));
    } finally {
      setIsRefreshing(false);
    }
  }, [id]);

  useEffect(() => { if (canRead) void load(); }, [canRead, load]);

  const isWaiting = loading || (canRead && state.status === 'loading');

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.safeArea}>
      <ELearningHeader title="Announcements" subtitle={workspace?.course.title} onBack={() => (router.canGoBack() ? router.back() : router.replace(courseHref(id)))} />
      {!loading && !canRead ? (
        <WorkspaceScreenState message={error ?? 'Enroll in this course to read its announcements.'} actionLabel="Back to course" onAction={() => router.replace(courseHref(id))} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => { if (!canRead) return; setIsRefreshing(true); void load(); }} tintColor={colors.accent} />}
        >
          {isWaiting ? [0, 1, 2].map((index) => (
            <View key={index} style={styles.card}>
              <Skeleton width="60%" height={18} borderRadius={8} />
              <Skeleton width="35%" height={12} borderRadius={6} />
              <Skeleton width="95%" height={14} borderRadius={7} />
              <Skeleton width="75%" height={14} borderRadius={7} />
            </View>
          )) : state.status === 'error' ? (
            <ELearningEmptyState icon={<Megaphone size={40} color={colors.mutedText} />} title="Announcements could not load" hint="Check your connection and try again." actionLabel="Try again" onAction={() => { setState({ status: 'loading', items: [] }); void load(); }} />
          ) : state.items.length === 0 ? (
            <ELearningEmptyState icon={<Megaphone size={40} color={colors.mutedText} />} title="No announcements yet" hint="When the instructor posts an update for this course, it appears here and on your E-Learning home." />
          ) : state.items.map((announcement) => (
            <View key={announcement.id} style={styles.card}>
              <View style={styles.head}>
                <Text accessibilityRole="header" style={styles.title}>{announcement.title}</Text>
                {announcement.important ? <StatusPill label="Important" tone="warning" /> : null}
              </View>
              <Text style={styles.meta}>{[announcement.authorName, formatWhen(announcement.createdAt)].filter(Boolean).join(' · ')}</Text>
              <Text selectable style={styles.body}>{announcement.body}</Text>
            </View>
          ))}
          <CopyrightFooter />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  scroll: { width: '100%', maxWidth: READABLE_COLUMN_WIDTH, alignSelf: 'center', padding: ELEARNING_GUTTER, paddingBottom: 40, gap: 12 },
  card: { padding: 16, gap: 8, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  title: { flex: 1, minWidth: 0, color: colors.text, fontSize: 16, fontWeight: '800', lineHeight: 22 },
  meta: { color: colors.mutedText, fontSize: 12 },
  body: { color: colors.secondaryText, fontSize: 15, lineHeight: 23 },
});
