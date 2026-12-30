import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { CheckCircle2, ChevronDown, ChevronRight, Circle, Lock } from 'lucide-react-native';
import PageHeader from '@/components/ui/PageHeader';
import CustomModal from '@/components/ui/CustomModal';
import { CourseModulesSkeleton } from '@/components/eLearning/ELearningSkeletons';
import LessonTypeIcon from '@/components/eLearning/course/LessonTypeIcon';
import { CourseAttachmentTextResults } from '@/components/eLearning/course/CourseAttachmentTextResults';
import { useAppData } from '@/lib/contexts/AppDataContext';
import { normalizeCourseAttachmentText } from '@/lib/types/courseAttachmentTextSearch';
import ModuleResources from '@/components/eLearning/course/ModuleResources';
import HeldModuleResources from '@/components/eLearning/resources/HeldModuleResources';
import { useLessonStaffView } from '@/lib/hooks/useLessonStaffView';
import WorkspaceScreenState from '@/components/eLearning/course/WorkspaceScreenState';
import { courseHref, lessonHref, lessonTypeLabel, pluralize } from '@/components/eLearning/course/workspaceHelpers';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useCourseWorkspace } from '@/lib/hooks/useCourseWorkspace';
import { isActiveEnrollment } from '@/lib/services/CourseService';
import { formatOpensAt, lessonOpensAt } from '@/lib/services/LearningDepthRules';
import { buildCourseResourceSearchIndex, buildCourseSearchIndex, searchCourseContent } from '@/lib/services/courseContentSearch';

/** Course modules with per-module completion, lessons and resources (web /eLearning/courses/[id]/modules). */
export default function CourseModulesScreen() {
  const router = useRouter();
  const { courseId } = useLocalSearchParams<{ courseId: string }>();
  const id = typeof courseId === 'string' ? courseId : '';
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { workspace, loading, refreshing, error, refresh } = useCourseWorkspace(id);
  const { activeUserId } = useAppData();
  const [expanded, setExpanded] = useState<string[]>([]);
  const [openError, setOpenError] = useState(false);
  const modules = useMemo(() => workspace?.modules ?? [], [workspace]);
  const enrollment = workspace?.enrollment ?? null;
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const searching = deferredQuery.trim().length >= 2 && isActiveEnrollment(enrollment);
  const attachmentQuery = normalizeCourseAttachmentText(query);
  const index = useMemo(() => searching ? buildCourseSearchIndex(modules) : [], [modules, searching]);
  const searchResults = useMemo(() => searchCourseContent(index, deferredQuery), [index, deferredQuery]);
  const resourceIndex = useMemo(() => searching ? buildCourseResourceSearchIndex(modules) : [], [modules, searching]);
  const resourceResults = useMemo(() => searchCourseContent(resourceIndex, deferredQuery), [resourceIndex, deferredQuery]);
  const hasResources = modules.some((module) => (module.resources?.length ?? 0) > 0);
  const completed = new Set(enrollment?.completedLessons ?? []);
  const lessonCount = modules.reduce((total, courseModule) => total + (courseModule.lessons?.length ?? 0), 0);
  // Timed release: lessons that have not opened yet are shown locked (the server refuses them until then).
  const [nowMs] = useState(() => Date.now());
  // Resources held until their lesson opens (resourceReleaseHold) are listed apart: staff open them, learners see when.
  const staffAccess = useLessonStaffView(activeUserId, id, workspace ? workspace.course.instructor.id : undefined);
  const resourceStaff = staffAccess.view.staff && !staffAccess.view.staffPreview;
  const matchedResources = resourceResults.matches.map(({ resource }) => resource);
  const matchedTitles = new Map(resourceResults.matches.map(({ resource, moduleTitle }) => [resource.id, moduleTitle]));

  useEffect(() => {
    if (modules.length > 0) setExpanded((current) => (current.length ? current : [modules[0].id]));
  }, [modules]);

  const toggle = (moduleId: string) => setExpanded((current) => current.includes(moduleId) ? current.filter((item) => item !== moduleId) : [...current, moduleId]);

  return (
    <SafeAreaView /* discipline-exempt safe-area-edges: the screen header applies the top inset */ edges={['left', 'right']} style={styles.safeArea}>
      <PageHeader title="Modules" onBackPress={() => router.back()} />
      {loading ? (
        <ScrollView contentContainerStyle={styles.scroll}><CourseModulesSkeleton /></ScrollView>
      ) : !workspace || !isActiveEnrollment(enrollment) ? (
        <WorkspaceScreenState message={error ?? 'Enroll in this course to see its modules.'} actionLabel="Back to course" onAction={() => router.replace(courseHref(id))} />
      ) : (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh(true)} tintColor={colors.accent} />}>
          <Text style={styles.title} numberOfLines={2}>{workspace.course.title}</Text>
          <Text style={styles.muted}>{pluralize(modules.length, 'Module', 'Modules')} • {pluralize(lessonCount, 'Lesson', 'Lessons')}</Text>
          {lessonCount > 0 || hasResources ? <View style={styles.flex}>
            <Text style={styles.moduleTitle}>Search course</Text>
            <TextInput accessibilityLabel="Search course" value={query} onChangeText={setQuery} maxLength={120}
              placeholder="Search lessons, transcripts and resources" placeholderTextColor={colors.mutedText} style={styles.search} returnKeyType="search" />
          </View> : null}
          {searching ? <View style={[styles.module, styles.searchResults]}>
            <Text accessibilityLiveRegion="polite" style={styles.moduleTitle}>{searchResults.total === 0 ? 'No matching lessons' : `${searchResults.total} matching ${searchResults.total === 1 ? 'lesson' : 'lessons'}`}</Text>
            {searchResults.total > searchResults.matches.length ? <Text style={styles.muted}>Refine your search to see more specific results.</Text> : null}
            {searchResults.matches.map(({ lesson, moduleTitle }) => <Pressable key={lesson.id} accessibilityRole="link" style={styles.lessonRow}
              onPress={() => router.push(lessonHref(id, lesson.id))}>
              <View style={styles.flex}><Text style={styles.lessonTitle}>{lesson.title}</Text><Text style={styles.small}>{moduleTitle}</Text></View>
              <ChevronRight size={16} color={colors.mutedText} />
            </Pressable>)}
            {hasResources ? <>
              <Text accessibilityLiveRegion="polite" style={styles.moduleTitle}>
                {resourceResults.total === 0 ? 'No matching resources' : `${resourceResults.total} matching ${resourceResults.total === 1 ? 'resource' : 'resources'}`}
              </Text>
              {resourceResults.total > resourceResults.matches.length ? <Text style={styles.muted}>Refine your search to see more specific resources.</Text> : null}
              <ModuleResources resources={matchedResources.filter((resource) => !resource.releaseHeld)} showHeading={false}
                moduleTitles={matchedTitles} onOpenError={() => setOpenError(true)} />
              <HeldModuleResources resources={matchedResources.filter((resource) => resource.releaseHeld)} staff={resourceStaff} nowMs={nowMs}
                moduleTitles={matchedTitles} onOpenError={() => setOpenError(true)} />
            </> : null}
            {activeUserId && enrollment?.userId === activeUserId && attachmentQuery.length >= 2 ? <CourseAttachmentTextResults
              key={JSON.stringify([activeUserId, id, attachmentQuery])} courseId={id} query={query} modules={modules}
              onOpenError={() => setOpenError(true)} /> : null}
          </View> : null}
          {!searching && modules.length === 0 ? <Text style={styles.muted}>This course has no published modules yet.</Text> : null}
          {!searching && modules.map((courseModule, index) => {
            const lessons = courseModule.lessons ?? [];
            const completedInModule = lessons.filter((lesson) => completed.has(lesson.id)).length;
            const isModuleDone = lessons.length > 0 && completedInModule === lessons.length;
            const isExpanded = expanded.includes(courseModule.id);
            return (
              <View key={courseModule.id} style={styles.module}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: isExpanded }} onPress={() => toggle(courseModule.id)} style={styles.moduleHeader}>
                  {isExpanded ? <ChevronDown size={20} color={colors.mutedText} /> : <ChevronRight size={20} color={colors.mutedText} />}
                  <View style={styles.flex}>
                    <View style={styles.inline}>
                      <Text style={styles.moduleTitle}>Module {index + 1}: {courseModule.title}</Text>
                      {isModuleDone ? <CheckCircle2 size={16} color={colors.successText} /> : null}
                    </View>
                    <Text style={styles.small}>{completedInModule} / {pluralize(lessons.length, 'item', 'items')} completed</Text>
                    {courseModule.availableFrom && Date.parse(courseModule.availableFrom) > nowMs ? (
                      <Text style={styles.opens}>{formatOpensAt(new Date(courseModule.availableFrom))}</Text>
                    ) : null}
                  </View>
                </Pressable>
                {isExpanded ? (
                  <View style={styles.moduleBody}>
                    {lessons.map((lesson) => {
                      const opensAt = lessonOpensAt(lesson, courseModule);
                      if (opensAt && opensAt.getTime() > nowMs && !completed.has(lesson.id)) {
                        return (
                          <View key={lesson.id} accessible accessibilityLabel={`${lesson.title}, not open yet. ${formatOpensAt(opensAt)}`} accessibilityState={{ disabled: true }} style={styles.lessonRow}>
                            <Lock size={20} color={colors.mutedText} />
                            <View style={styles.lessonIcon}><LessonTypeIcon type={lesson.type} size={16} /></View>
                            <View style={styles.flex}>
                              <Text numberOfLines={2} style={[styles.lessonTitle, styles.lockedTitle]}>{lesson.title}</Text>
                              <Text style={styles.opens}>{formatOpensAt(opensAt)}</Text>
                            </View>
                          </View>
                        );
                      }
                      return (
                      <Pressable key={lesson.id} accessibilityRole="button" accessibilityLabel={`${lesson.title}${completed.has(lesson.id) ? ', completed' : ''}`} android_ripple={{ color: colors.control }} onPress={() => router.push(lessonHref(id, lesson.id))} style={styles.lessonRow}>
                        {completed.has(lesson.id) ? <CheckCircle2 size={20} color={colors.successText} /> : <Circle size={20} color={colors.mutedText} />}
                        <View style={styles.lessonIcon}><LessonTypeIcon type={lesson.type} size={16} /></View>
                        <View style={styles.flex}>
                          <Text numberOfLines={2} style={styles.lessonTitle}>{lesson.title}</Text>
                          <Text style={styles.small}>
                            {[lessonTypeLabel(lesson.type), lesson.duration ? pluralize(lesson.duration, 'minute', 'minutes') : null, lesson.type === 'quiz' || lesson.type === 'assignment' ? `${lesson.points ?? 0} pts` : null].filter(Boolean).join(' · ')}
                          </Text>
                        </View>
                        <ChevronRight size={16} color={colors.mutedText} />
                      </Pressable>
                      );
                    })}
                    {lessons.length === 0 ? <Text style={[styles.small, styles.emptyModule]}>No content available in this module yet.</Text> : null}
                    <ModuleResources resources={(courseModule.resources ?? []).filter((resource) => !resource.releaseHeld)} onOpenError={() => setOpenError(true)} />
                    <HeldModuleResources resources={(courseModule.resources ?? []).filter((resource) => resource.releaseHeld)} staff={resourceStaff} nowMs={nowMs}
                      onOpenError={() => setOpenError(true)} />
                  </View>
                ) : null}
              </View>
            );
          })}
          <CopyrightFooter />
        </ScrollView>
      )}
      <CustomModal visible={openError} type="error" title="Could not open" message="This resource could not be opened on this device." onClose={() => setOpenError(false)} />
    </SafeAreaView>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.canvas },
  scroll: { padding: 16, gap: 12, paddingBottom: 40 },
  title: { color: colors.text, fontSize: 22, fontWeight: '900' },
  search: { minHeight: 46, borderColor: colors.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, color: colors.text, backgroundColor: colors.input },
  searchResults: { gap: 5, padding: 12 },
  muted: { color: colors.mutedText, fontSize: 13 },
  module: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  moduleHeader: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 },
  moduleBody: { borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: 14, paddingBottom: 6 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  flex: { flex: 1, gap: 3 },
  moduleTitle: { color: colors.text, fontSize: 15, fontWeight: '800', flexShrink: 1 },
  small: { color: colors.mutedText, fontSize: 12 },
  lessonRow: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  lessonIcon: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.control },
  lessonTitle: { color: colors.text, fontSize: 14, fontWeight: '600' },
  emptyModule: { paddingVertical: 14, textAlign: 'center', fontStyle: 'italic' },
  opens: { color: colors.warningText, fontSize: 12, fontWeight: '700' },
  lockedTitle: { color: colors.mutedText },
});
