import RichBlogContent from '@/components/blog/RichBlogContent';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import CustomModal from '@/components/ui/CustomModal';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  FileText,
  ListOrdered,
  Lock,
  PlayCircle,
} from 'lucide-react-native';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useAppData } from '@/lib/contexts/AppDataContext';
import { LessonStudyPanel } from '@/components/eLearning/study/LessonStudyPanel';
import { LessonContentSkeleton } from '@/components/eLearning/ELearningSkeletons';
import { courseService, isActiveEnrollment } from '@/lib/services/CourseService';
import { courseMediaLinkService, isExternalVideoPage, isInlineCourseVideo } from '@/lib/services/CourseMediaLinkService';
import CustomVideoPlayer from '@/components/media/CustomVideoPlayer';
import { parseVideoTranscript } from '@/lib/services/videoTranscript';
import LessonQuiz from '@/components/eLearning/LessonQuiz';
import LessonAssignment from '@/components/eLearning/LessonAssignment';
import { useLessonBody } from '@/lib/hooks/useLessonBody';
import { useLessonStaffView } from '@/lib/hooks/useLessonStaffView';
import { earlyLessonMode, fileOpenErrorMessage, heldBodyAction, LEARNER_VIEW, mediaLinkAction, staffEarlyBanner, staffPreviewEarlyBanner } from '@/lib/services/LessonStaffViewRules';
import LessonOutlineSheet from '@/components/eLearning/LessonOutlineSheet';
import AssignmentDetails from '@/components/eLearning/course/AssignmentDetails';
import AssignmentProjectButton from '@/components/eLearning/course/AssignmentProjectButton';
import { courseHref, lessonTypeLabel, openCourseFile } from '@/components/eLearning/course/workspaceHelpers';
import { ELEARNING_ACTION_GREEN, ELEARNING_GUTTER, ProgressBar, formatMinutes, roundProgress } from '@/components/eLearning/ELearningParts';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useCountdownTicker } from '@/lib/hooks/useCountdownTicker';
import { formatOpensAt, lessonOpensAt, opensInText } from '@/lib/services/LearningDepthRules';
import type { Course, CourseModule, CourseLesson, Enrollment, QuizAttemptRecord, QuizAttemptResult } from '@/lib/types/course';
import { useContentWidth } from '@/lib/hooks/useContentWidth';
import LessonTextSheet from '@/components/eLearning/course/LessonTextSheet';

const LESSON_MAX_WIDTH = 820;

export default function LessonScreen() {
  const router = useRouter();
  // lessonId opens one lesson (web /lesson/[id], /quiz/[id], /assignment/[id]); without it the next unfinished lesson opens.
  const { courseId, lessonId } = useLocalSearchParams<{ courseId: string; lessonId?: string }>();
  const id = typeof courseId === 'string' ? courseId : '';
  const requestedLessonId = typeof lessonId === 'string' && lessonId ? lessonId : null;
  const { colors } = useAppTheme();
  const { bottom: bottomInset } = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const width = useContentWidth();
  const { activeUserId } = useAppData();
  const [transcriptLessonId, setTranscriptLessonId] = useState<string | null>(null);

  const [course, setCourse] = useState<Course | null>(null);
  const [curriculum, setCurriculum] = useState<CourseModule[]>([]);
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [currentLessonIndex, setCurrentLessonIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showDrawer, setShowDrawer] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingCompletion, setSavingCompletion] = useState(false);
  // Not enrolled: only the course's preview lessons open, and progress is not saved.
  const [isPreviewMode, setIsPreviewMode] = useState(false);
  const [isAssignmentSubmitted, setIsAssignmentSubmitted] = useState(false);
  const [quizHistory, setQuizHistory] = useState<{ lessonId: string; attempts: QuizAttemptRecord[] } | null>(null);
  // `action` turns the dialog's button into a next step (open the work still left, or the grades) with a "Not now" choice.
  const [dialogState, setDialogState] = useState<{
    visible: boolean;
    type: 'error' | 'warning' | 'info' | 'success';
    title: string;
    message: string;
    action?: { label: string; onPress: () => void };
  }>({
    visible: false,
    type: 'info',
    title: '',
    message: '',
  });
  const loadGenerationRef = useRef(0);

  const allLessons = useMemo(() => {
    const list: CourseLesson[] = [];
    for (const mod of curriculum) {
      if (mod.lessons) list.push(...mod.lessons);
    }
    return list;
  }, [curriculum]);

  const outlineLesson = allLessons[currentLessonIndex] ?? null;

  const loadData = useCallback(async () => {
    if (!id) return;
    const loadGeneration = ++loadGenerationRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const [courseData, enrollData] = await Promise.all([
        courseService.getCourse(id),
        activeUserId ? courseService.getEnrollmentStatus(activeUserId, id) : null,
      ]);
      const isEnrolled = isActiveEnrollment(enrollData);
      // Course staff who are not enrolled (assistants, administrators, the instructor) read the lessons the rules show them.
      const staffView = courseData && activeUserId && !isEnrolled
        ? await courseService.getLessonStaffView(id, courseData.instructor.id).catch(() => LEARNER_VIEW) : LEARNER_VIEW;
      const staffReader = staffView.staff && !staffView.staffPreview;
      const modulesData = courseData ? await courseService.getCourseCurriculum(id, isEnrolled || staffReader ? 'enrolled' : 'preview') : [];
      if (loadGeneration !== loadGenerationRef.current) return;
      const lessons = courseService.flattenLessons(modulesData);
      const requestedIndex = requestedLessonId ? lessons.findIndex((lesson) => lesson.id === requestedLessonId) : -1;
      setCourse(courseData);
      setEnrollment(isEnrolled ? enrollData : null);
      setIsPreviewMode(!isEnrolled);
      if (!isEnrolled && !staffReader && (lessons.length === 0 || (requestedLessonId && requestedIndex < 0))) {
        setCurriculum([]);
        setLoadError(enrollData ? `Your enrollment is ${enrollData.status}. Lessons open again once it is active.` : 'Enroll in this course before opening its lessons.');
        return;
      }
      setCurriculum(modulesData);
      const nextLessonId = courseService.nextLesson(modulesData, isEnrolled ? enrollData : null)?.lesson.id;
      const resumeIndex = nextLessonId ? lessons.findIndex((lesson) => lesson.id === nextLessonId) : 0;
      setCurrentLessonIndex(requestedIndex >= 0 ? requestedIndex : Math.max(0, resumeIndex));
      if (requestedLessonId && requestedIndex < 0) {
        setDialogState({ visible: true, type: 'info', title: 'Lesson unavailable', message: 'That lesson is not published or was removed. Showing your next lesson instead.' });
      }
    } catch (err) {
      console.error('[LessonScreen] Error:', err);
      if (loadGeneration !== loadGenerationRef.current) return;
      setLoadError('Lesson content could not be loaded. Check your connection and try again.');
    } finally {
      if (loadGeneration === loadGenerationRef.current) setLoading(false);
    }
  }, [id, activeUserId, requestedLessonId]);

  useEffect(() => {
    void loadData();
    return () => {
      loadGenerationRef.current += 1;
    };
  }, [loadData]);

  const isCompleted = Boolean(
    outlineLesson && enrollment?.completedLessons?.includes(outlineLesson.id)
  );

  useEffect(() => { setIsAssignmentSubmitted(false); }, [outlineLesson?.id]);

  // Timed release: before its opening time a learner sees when the lesson opens (with a countdown) instead of its content.
  // The server refuses completion, quiz attempts, hand-ins and file links until then; the instructor is not held back.
  const currentModule = outlineLesson ? curriculum.find((entry) => entry.id === outlineLesson.moduleId) : undefined;
  const opensAt = outlineLesson ? lessonOpensAt(outlineLesson, currentModule) : null;
  const opensAtMs = opensAt?.getTime() ?? 0;
  const [mountedAt] = useState(() => Date.now());
  const nowMs = useCountdownTicker(opensAtMs > mountedAt);
  // Course staff (instructor, administrators, assistants of any class) read it before the opening, read only with a
  // banner; a staff preview session reads it through the read-only lesson_body_preview (files and videos stay closed
  // there, since media_link is refused in preview).
  const staffAccess = useLessonStaffView(activeUserId, id ?? '', course ? course.instructor.id : undefined);
  const unopened = Boolean(opensAt && opensAtMs > nowMs && !isCompleted);
  const earlyMode = !unopened ? 'open' : staffAccess.loading ? 'pending' : earlyLessonMode(staffAccess.view, false);
  const previewEarly = earlyMode === 'preview_blocked';
  const staffEarly = earlyMode === 'staff_early' || previewEarly;
  const isLocked = earlyMode !== 'open' && !staffEarly;
  const isStaffReader = staffAccess.view.staff && !staffAccess.view.staffPreview;
  // A timed lesson's body (text, file, transcript, quiz questions, attachments) stays on the server until it opens
  // (bodyGated): it is loaded once the lesson is open here.
  const bodyAction = heldBodyAction(staffAccess.view, !unopened) ?? 'lesson_body';
  const heldBack = useLessonBody(outlineLesson, Boolean(outlineLesson) && !isLocked, bodyAction);
  const currentLesson = heldBack.lesson;
  const transcript = useMemo(() => parseVideoTranscript(currentLesson?.transcript ?? ''), [currentLesson?.transcript]);

  // Course files play from a short-lived signed link the server issues after checking access (external links as they are).
  const mediaLessonId = currentLesson?.id ?? '';
  const storedMediaUrl = currentLesson?.mediaUrl ?? '';
  const [resolvedMedia, setResolvedMedia] = useState<{ attempt: string; url: string } | null>(null);
  const [mediaRetry, setMediaRetry] = useState<{ source: string; number: number } | null>(null);
  const [failedMediaAttempt, setFailedMediaAttempt] = useState('');
  const mediaSource = JSON.stringify([activeUserId, mediaLessonId, storedMediaUrl]);
  const retryNumber = mediaRetry?.source === mediaSource ? mediaRetry.number : 0;
  const mediaAttempt = JSON.stringify([mediaSource, retryNumber]);
  // Video, files and captions sign through media_link_preview in a staff preview session (read only, staff only).
  const mediaAction = mediaLinkAction(staffAccess.view);
  const playsInline = !isLocked && currentLesson?.type === 'video' && isInlineCourseVideo(storedMediaUrl);
  useEffect(() => {
    if (!mediaLessonId || !playsInline) return;
    let cancelled = false;
    void courseMediaLinkService.openableUrl({ kind: 'lesson', lessonId: mediaLessonId }, storedMediaUrl, retryNumber > 0, mediaAction).then((url) => {
      if (!cancelled) setResolvedMedia({ attempt: mediaAttempt, url });
    }).catch(() => {
      if (!cancelled) setFailedMediaAttempt(mediaAttempt);
    });
    return () => { cancelled = true; };
  }, [mediaAction, mediaAttempt, mediaLessonId, playsInline, retryNumber, storedMediaUrl]);
  const playableUrl = resolvedMedia?.attempt === mediaAttempt ? resolvedMedia.url : '';
  const mediaFailed = failedMediaAttempt === mediaAttempt;
  const handleRetryMedia = () => setMediaRetry({ source: mediaSource, number: retryNumber + 1 });

  const enrollmentId = enrollment?.id ?? null;
  // The learner's past attempts at the open quiz (extra: the quiz works without them).
  const loadQuizHistory = useCallback(async (lessonId: string) => {
    if (!activeUserId) return;
    try {
      const attempts = await courseService.getMyQuizAttempts(activeUserId, lessonId);
      setQuizHistory({ lessonId, attempts });
    } catch (error: unknown) {
      console.warn('[LessonScreen.loadQuizHistory] Attempt history unavailable:', error instanceof Error ? error.message : 'Unknown error');
    }
  }, [activeUserId]);

  useEffect(() => {
    if (currentLesson?.type === 'quiz' && enrollmentId && !isPreviewMode) void loadQuizHistory(currentLesson.id);
  }, [currentLesson?.id, currentLesson?.type, enrollmentId, isPreviewMode, loadQuizHistory]);

  const handleToggleComplete = async () => {
    if (!enrollment || !currentLesson || isCompleted || savingCompletion) return;
    setSavingCompletion(true);
    try {
      await courseService.markLessonCompleted(enrollment.id, currentLesson.id, allLessons.length);
      const updated = await courseService.getEnrollmentStatus(enrollment.userId, id);
      setEnrollment(updated);
      // Like the website, completing a lesson moves on to the next one.
      if (currentLessonIndex < allLessons.length - 1) {
        setCurrentLessonIndex((index) => index + 1);
      } else {
        showEndOfCourse(updated);
      }
    } catch (error) {
      console.error('[LessonScreen] Completion failed:', error);
      setDialogState({
        visible: true,
        type: 'error',
        title: 'Progress not saved',
        message: 'Your lesson progress could not be confirmed. Please try again.',
      });
    } finally {
      setSavingCompletion(false);
    }
  };

  /**
   * At the last lesson: "finished" only when every lesson really is done; otherwise name the first open item and offer
   * to jump to it, because reaching the end of the list is not the same as finishing the course.
   */
  const showEndOfCourse = (latest: Enrollment | null) => {
    const step = courseService.nextStep(curriculum, latest ?? enrollment);
    if (step.kind === 'lesson' || step.kind === 'overdue') {
      const remaining = courseService.completion(curriculum, latest ?? enrollment);
      const left = remaining.all.total - remaining.all.done;
      const targetId = step.lesson.id;
      setDialogState({
        visible: true, type: 'info', title: 'Last lesson reached',
        message: `${left === 1 ? 'One item is' : `${left} items are`} still open, starting with "${step.lesson.title}".`,
        action: { label: 'Open it', onPress: () => handleSelectLesson(targetId) },
      });
      return;
    }
    setDialogState({
      visible: true, type: 'success', title: 'You finished the course',
      message: 'Every lesson is done. Your quiz scores and assignment feedback are on your grades page.',
      action: { label: 'See grades', onPress: () => router.push(courseHref(id, 'grades')) },
    });
  };

  const handleSubmitQuiz = async (answers: number[], operationId: string): Promise<QuizAttemptResult | null> => {
    if (!enrollment || !currentLesson) throw new Error('Enroll in this course before taking the quiz.');
    const lessonId = currentLesson.id;
    try {
      return await courseService.submitQuiz(enrollment.id, lessonId, answers, operationId);
    } finally {
      // Progress, attempts used and the best score come back on the enrollment, refused or not.
      void courseService.getEnrollmentStatus(enrollment.userId, id).then((updated) => { if (updated) setEnrollment(updated); }).catch(() => undefined);
      void loadQuizHistory(lessonId);
    }
  };

  const handleOpenMaterial = async (kind: 'lesson' | 'lesson_captions' = 'lesson') => {
    const url = kind === 'lesson_captions' ? currentLesson?.captionsUrl : currentLesson?.mediaUrl;
    if (!currentLesson || !url) return;
    const opened = await openCourseFile({ kind, lessonId: currentLesson.id }, url, mediaAction);
    if (!opened) setDialogState({ visible: true, type: 'error', title: 'Could not open', message: fileOpenErrorMessage(staffAccess.view) });
  };

  const handleNext = () => {
    if (currentLessonIndex < allLessons.length - 1) {
      setCurrentLessonIndex((idx) => idx + 1);
    }
  };

  const handlePrev = () => {
    if (currentLessonIndex > 0) {
      setCurrentLessonIndex((idx) => idx - 1);
    }
  };

  const handleSelectLesson = (lessonId: string) => {
    const index = allLessons.findIndex((lesson) => lesson.id === lessonId);
    if (index >= 0) setCurrentLessonIndex(index);
    setShowDrawer(false);
  };

  // At the end of the course the primary button leads back instead of turning into a dead "Next" button.
  const handleBackToCourse = () => {
    if (router.canGoBack()) router.back();
    else router.replace(courseHref(id));
  };

  const hasNext = currentLessonIndex < allLessons.length - 1;
  const hasPrevious = currentLessonIndex > 0;
  // A quiz with questions is completed by submitting it and an assignment by handing it in (the server completes both);
  // everything else is marked done by hand.
  const isQuizWithQuestions = currentLesson?.type === 'quiz' && (currentLesson.quizQuestions?.length ?? 0) > 0;
  const isAssignment = currentLesson?.type === 'assignment';
  const canMarkComplete = Boolean(currentLesson) && !isLocked && !staffEarly && heldBack.status === 'ready' && !isPreviewMode && !isQuizWithQuestions && !isAssignment && !isCompleted;
  const isVideoLesson = !isLocked && currentLesson?.type === 'video' && (playsInline || !currentLesson.mediaUrl);
  const courseProgress = enrollment ? roundProgress(enrollment.progress) : allLessons.length ? Math.round(((currentLessonIndex + 1) / allLessons.length) * 100) : 0;
  const playerHeight = Math.min(520, Math.round(width * 9 / 16));
  const primaryLabel = canMarkComplete ? (savingCompletion ? 'Saving…' : 'Mark complete') : hasNext ? 'Next lesson' : 'Back to course';
  const handlePrimary = () => {
    if (canMarkComplete) { void handleToggleComplete(); return; }
    if (hasNext) { handleNext(); return; }
    handleBackToCourse();
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      {/* Thin top bar: back, "Lesson 3 of 12" with the course name, the outline, and the course progress underneath. */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Go back" style={styles.iconButton}>
          <ArrowLeft size={22} color={colors.icon} />
        </Pressable>
        <View style={styles.headerCopy}>
          <Text numberOfLines={1} style={styles.headerTitle}>{currentLesson ? `Lesson ${currentLessonIndex + 1} of ${allLessons.length}` : 'Lesson'}</Text>
          {course?.title ? <Text numberOfLines={1} style={styles.headerSubtitle}>{course.title}</Text> : null}
        </View>
        <Pressable onPress={() => setShowDrawer(true)} disabled={allLessons.length === 0} accessibilityRole="button" accessibilityLabel="Course outline" style={styles.iconButton}>
          <ListOrdered size={22} color={allLessons.length ? colors.icon : colors.disabledText} />
        </Pressable>
      </View>
      {currentLesson ? <ProgressBar value={courseProgress} height={3} accessibilityLabel={enrollment ? 'Course progress' : 'Position in course'} /> : null}

      {loading ? (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
          <LessonContentSkeleton />
        </ScrollView>
      ) : !currentLesson ? (
        <View style={styles.centerContainer}>
          <Text style={styles.errorText}>{loadError ?? 'This course does not have published lessons yet.'}</Text>
          {loadError ? (
            <Pressable onPress={() => void loadData()} style={styles.retryButton} accessibilityRole="button">
              <Text style={styles.retryButtonText}>Try again</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        // KeyboardSafeView shrinks the page above the keyboard so inline inputs low in it stay visible.
        <KeyboardSafeView style={styles.flex}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
            {/* Content first: only video lessons get the full-width player area; reading, quiz and file lessons start with their text. */}
            {isVideoLesson ? (
              <View style={[styles.playerBox, { height: playerHeight }]}>
                {mediaFailed ? (
                  <View style={styles.videoPlaceholder}>
                    <Text accessibilityLiveRegion="polite" style={styles.videoPlaceholderText}>The video could not load.</Text>
                    <Pressable accessibilityRole="button" onPress={handleRetryMedia} style={styles.retryButton}>
                      <Text style={styles.retryButtonText}>Reload video</Text>
                    </Pressable>
                  </View>
                ) : playsInline && playableUrl ? (
                  <CustomVideoPlayer key={mediaAttempt} url={playableUrl} autoPlay={false} showSpeed onRetry={handleRetryMedia}
                    captions={transcript.kind === 'captions' ? transcript.cues : undefined} />
                ) : playsInline ? (
                  <View accessible accessibilityLabel="Loading the video" style={styles.videoPlaceholder}>
                    <ActivityIndicator color={colors.accent} />
                  </View>
                ) : (
                  <View style={styles.videoPlaceholder}>
                    <PlayCircle size={48} color={colors.accent} />
                    <Text style={styles.videoPlaceholderText}>The video for this lesson is not available yet</Text>
                  </View>
                )}
              </View>
            ) : null}

            <View style={styles.lessonBody}>
              <View style={styles.titleBlock}>
                <Text accessibilityRole="header" style={styles.lessonTitle}>{currentLesson.title}</Text>
                <View style={styles.metaRow}>
                  <Text numberOfLines={1} style={styles.lessonMeta}>
                    {[lessonTypeLabel(currentLesson.type), currentLesson.duration ? formatMinutes(currentLesson.duration) : null].filter(Boolean).join(' · ')}
                  </Text>
                  {isCompleted ? (
                    <View style={styles.doneTag}><CheckCircle2 size={14} color={colors.successText} /><Text style={styles.doneTagText}>Completed</Text></View>
                  ) : null}
                </View>
              </View>

              {staffEarly && opensAt ? (
                <View accessible accessibilityRole="text" style={styles.staffBanner}>
                  <Lock size={16} color={colors.warningText} />
                  <Text style={styles.staffBannerText}>{previewEarly ? staffPreviewEarlyBanner(opensAt) : staffEarlyBanner(opensAt)}</Text>
                </View>
              ) : null}

              {earlyMode === 'pending' ? (
                <View accessible accessibilityLiveRegion="polite" accessibilityLabel="Loading the lesson" style={styles.contentCard}>
                  <Text style={styles.contentText}>Loading the lesson…</Text>
                </View>
              ) : isLocked && opensAt ? (
                <View accessible accessibilityLiveRegion="polite" accessibilityLabel={`This lesson isn't open yet. ${formatOpensAt(opensAt)}${opensInText(opensAt, nowMs) ? `, ${opensInText(opensAt, nowMs)}` : ''}.`} style={styles.lockedCard}>
                  <Lock size={36} color={colors.warningText} />
                  <Text style={styles.lockedTitle}>This lesson isn&apos;t open yet</Text>
                  <Text style={styles.lockedText}>{formatOpensAt(opensAt)}{opensInText(opensAt, nowMs) ? `, ${opensInText(opensAt, nowMs)}` : ''}.</Text>
                  <Text style={styles.lockedHint}>Your instructor releases it on a schedule. It unlocks here on its own.</Text>
                </View>
              ) : heldBack.status === 'loading' ? (
                <View accessible accessibilityLiveRegion="polite" accessibilityLabel="Loading the lesson" style={styles.contentCard}>
                  <Text style={styles.contentText}>Loading the lesson…</Text>
                </View>
              ) : heldBack.status === 'error' ? (
                <View accessibilityLiveRegion="polite" style={[styles.contentCard, { gap: 12 }]}>
                  <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>This lesson could not load</Text>
                  <Text style={styles.contentText}>{heldBack.error}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Try loading the lesson again" onPress={heldBack.retry} android_ripple={{ color: colors.control }} style={styles.materialButton}>
                    <Text style={styles.materialButtonText}>Try again</Text>
                  </Pressable>
                </View>
              ) : (
              <>
              {isPreviewMode && isStaffReader && !staffEarly ? (
                <View style={styles.previewBanner}>
                  <Eye size={16} color={colors.accentText} />
                  <Text style={styles.previewText}>Staff view: progress is not recorded.</Text>
                </View>
              ) : isPreviewMode && !isStaffReader ? (
                <View style={styles.previewBanner}>
                  <Eye size={16} color={colors.accentText} />
                  <Text style={styles.previewText}>Preview lesson. Enroll in this course to save progress and unlock every lesson.</Text>
                </View>
              ) : null}


              {currentLesson.type === 'quiz' && (staffEarly || (isPreviewMode && isStaffReader)) ? (
                <View style={[styles.contentCard, { gap: 10 }]}>
                  {(currentLesson.quizQuestions ?? []).length === 0 ? <Text style={styles.contentText}>No questions yet.</Text> : null}
                  {(currentLesson.quizQuestions ?? []).map((question, questionIndex) => (
                    <View key={question.id || String(questionIndex)} style={{ gap: 4 }}>
                      <Text style={[styles.contentText, { fontWeight: '700' }]}>{questionIndex + 1}. {question.title}</Text>
                      {question.options.length > 0
                        ? question.options.map((option, optionIndex) => <Text key={optionIndex} style={styles.contentText}>{'•'} {option}</Text>)
                        : <Text style={styles.lockedHint}>Short answer</Text>}
                    </View>
                  ))}
                </View>
              ) : currentLesson.type === 'quiz' && isPreviewMode ? (
                <View style={styles.contentCard}>
                  <Text style={styles.contentText}>Enroll in this course to take this quiz.</Text>
                </View>
              ) : currentLesson.type === 'quiz' ? (
                <LessonQuiz
                  key={currentLesson.id}
                  lessonId={currentLesson.id}
                  questions={currentLesson.quizQuestions ?? []}
                  isCompleted={isCompleted}
                  maxAttempts={currentLesson.maxAttempts ?? null}
                  submissionWindow={currentLesson.submissionWindow}
                  summary={enrollment?.quizSummary?.[currentLesson.id] ?? null}
                  history={quizHistory?.lessonId === currentLesson.id ? quizHistory.attempts : []}
                  allowanceText={(used, max) => courseService.attemptAllowanceText(used, max)}
                  onSubmit={handleSubmitQuiz}
                  continueLabel={hasNext ? 'Next lesson' : 'Back to course'}
                  onContinue={hasNext ? handleNext : handleBackToCourse}
                />
              ) : (
                <View style={styles.contentCard}>
                  {/* Instructors write lesson text in the web's rich editor, so it is HTML there. RichBlogContent turns it into
                      native headings, lists, links and images (no WebView, nothing runs); plain lessons stay plain text. */}
                  {currentLesson.contentHtml ? (
                    <RichBlogContent content={currentLesson.contentHtml} />
                  ) : (
                    <Text selectable style={styles.contentText}>
                      {currentLesson.content || currentLesson.description || (currentLesson.mediaUrl ? 'Open the lesson material below.' : 'No text content was provided for this lesson.')}
                    </Text>
                  )}
                  <LessonTextSheet html={currentLesson.contentHtml} text={currentLesson.content || currentLesson.description} />
                </View>
              )}

              {/* Assignment order: instructions (above), then points, due date and reference files, then the submission. */}
              {currentLesson.type === 'assignment' ? (
                <AssignmentDetails
                  lesson={currentLesson}
                  isSubmitted={isAssignmentSubmitted || isCompleted}
                  fileAction={mediaAction}
                  onOpenError={() => setDialogState({ visible: true, type: 'error', title: 'Could not open', message: fileOpenErrorMessage(staffAccess.view) })}
                />
              ) : null}

              {currentLesson.mediaUrl && currentLesson.type !== 'quiz' && !playsInline ? (
                <Pressable accessibilityRole="link" onPress={() => void handleOpenMaterial()} android_ripple={{ color: colors.control }} style={styles.materialButton}>
                  <FileText size={18} color={colors.accentText} />
                  <Text numberOfLines={1} style={styles.materialButtonText}>{currentLesson.type === 'video' && isExternalVideoPage(storedMediaUrl) ? 'Open video provider' : 'Open lesson material'}</Text>
                  <ChevronRight size={18} color={colors.mutedText} />
                </Pressable>
              ) : null}

              {currentLesson.transcript ? <View style={{ gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
                <Pressable accessibilityRole="button" accessibilityState={{ expanded: transcriptLessonId === currentLesson.id }}
                  onPress={() => setTranscriptLessonId(transcriptLessonId === currentLesson.id ? null : currentLesson.id)}
                  style={{ minHeight: 44, justifyContent: 'center' }}>
                  <Text style={{ color: colors.accentText, fontWeight: '700' }}>{transcriptLessonId === currentLesson.id ? 'Hide transcript' : 'Show transcript'}</Text>
                </Pressable>
                {transcriptLessonId === currentLesson.id ? <Text selectable style={{ color: colors.text, lineHeight: 22 }}>{transcript.text}</Text> : null}
              </View> : null}

              {currentLesson.type === 'video' && currentLesson.captionsUrl ? (
                <Pressable accessibilityRole="link" onPress={() => void handleOpenMaterial('lesson_captions')} android_ripple={{ color: colors.control }} style={styles.materialButton}>
                  <FileText size={18} color={colors.accentText} />
                  <Text style={styles.materialButtonText}>Download captions</Text>
                  <ChevronRight size={18} color={colors.mutedText} />
                </Pressable>
              ) : null}

              {!isPreviewMode && activeUserId && enrollment?.userId === activeUserId ? (
                <>
                  <LessonStudyPanel key={`${activeUserId}:${id}:${currentLesson.id}`} courseId={id} lessonId={currentLesson.id} />
                  {currentLesson.type === 'assignment' && course?.status === 'published' ? <AssignmentProjectButton key={`${activeUserId}:${currentLesson.id}`} courseId={id} lessonId={currentLesson.id} /> : null}
                </>
              ) : null}

              {currentLesson.type === 'assignment' && enrollment && activeUserId ? (
                <LessonAssignment
                  key={currentLesson.id}
                  userId={activeUserId}
                  courseId={id}
                  lesson={currentLesson}
                  onSubmitted={() => void courseService.getEnrollmentStatus(enrollment.userId, id).then(setEnrollment).catch(() => undefined)}
                  onSubmissionChange={(submission) => setIsAssignmentSubmitted(Boolean(submission))}
                />
              ) : null}
              </>
              )}
            </View>
            <CopyrightFooter />
          </ScrollView>
        </KeyboardSafeView>
      )}

      {/* Sticky bottom bar inside the safe area: Previous · Mark complete (or Next) · Next. */}
      {currentLesson && !loading ? (
        <View style={[styles.bottomBar, { paddingBottom: bottomInset }]}>
          {hasNext && allLessons[currentLessonIndex + 1] ? (
            <Text numberOfLines={1} style={styles.upNext}>Next: {allLessons[currentLessonIndex + 1].title}</Text>
          ) : null}
          <View style={styles.bottomRow}>
            <Pressable
              onPress={handlePrev}
              disabled={!hasPrevious}
              accessibilityRole="button"
              accessibilityLabel="Previous lesson"
              accessibilityState={{ disabled: !hasPrevious }}
              style={[styles.navButton, !hasPrevious && styles.navButtonDisabled]}
            >
              <ChevronLeft size={22} color={hasPrevious ? colors.text : colors.disabledText} />
            </Pressable>
            <Pressable
              onPress={handlePrimary}
              disabled={savingCompletion}
              accessibilityRole="button"
              accessibilityState={{ busy: savingCompletion }}
              android_ripple={{ color: 'rgba(255,255,255,0.2)' }}
              style={styles.primaryButton}
            >
              {savingCompletion ? <ActivityIndicator size="small" color="#ffffff" /> : canMarkComplete ? <Check size={18} color="#ffffff" strokeWidth={2.6} /> : null}
              <Text numberOfLines={1} style={styles.primaryButtonText}>{primaryLabel}</Text>
              {!canMarkComplete && hasNext ? <ChevronRight size={18} color="#ffffff" /> : null}
            </Pressable>
            {canMarkComplete && hasNext ? (
              <Pressable onPress={handleNext} accessibilityRole="button" accessibilityLabel="Skip to next lesson" style={styles.navButton}>
                <ChevronRight size={22} color={colors.text} />
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      <LessonOutlineSheet
        visible={showDrawer}
        modules={curriculum}
        currentLessonId={currentLesson?.id ?? null}
        completedLessonIds={enrollment?.completedLessons ?? []}
        onSelect={handleSelectLesson}
        onClose={() => setShowDrawer(false)}
      />

      <CustomModal
        visible={dialogState.visible}
        type={dialogState.type}
        title={dialogState.title}
        message={dialogState.message}
        confirmText={dialogState.action?.label ?? 'OK'}
        cancelText={dialogState.action ? 'Not now' : undefined}
        onConfirm={dialogState.action ? () => {
          const action = dialogState.action;
          setDialogState((prev) => ({ ...prev, visible: false, action: undefined }));
          action?.onPress();
        } : undefined}
        onClose={() => setDialogState((prev) => ({ ...prev, visible: false, action: undefined }))}
      />
    </SafeAreaView>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvas },
  flex: { flex: 1 },
  header: { height: 56, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4, backgroundColor: colors.surface },
  iconButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24 },
  headerCopy: { flex: 1, minWidth: 0, alignItems: 'center' },
  headerTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  headerSubtitle: { color: colors.mutedText, fontSize: 12, marginTop: 1 },
  centerContainer: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  errorText: { color: colors.text, fontSize: 16, textAlign: 'center' },
  retryButton: { minHeight: 48, paddingHorizontal: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: ELEARNING_ACTION_GREEN },
  retryButtonText: { color: '#ffffff', fontWeight: '800' },
  scrollContent: { paddingBottom: 24 },
  playerBox: { width: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: '#0f172a' },
  videoPlaceholder: { alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 24 },
  videoPlaceholderText: { color: '#e2e8f0', fontSize: 14, fontWeight: '600', textAlign: 'center' },
  // Centred on tablets, so a line of lesson text stays readable.
  lessonBody: { width: '100%', maxWidth: LESSON_MAX_WIDTH, alignSelf: 'center', padding: ELEARNING_GUTTER, gap: 16 },
  titleBlock: { gap: 6 },
  lessonTitle: { color: colors.text, fontSize: 22, fontWeight: '800', lineHeight: 28 },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  lessonMeta: { color: colors.mutedText, fontSize: 13, fontWeight: '600' },
  doneTag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.successSurface },
  doneTagText: { color: colors.successText, fontSize: 12, fontWeight: '700' },
  staffBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.warningBorder, backgroundColor: colors.warningSurface },
  staffBannerText: { flex: 1, color: colors.warningText, fontSize: 13, fontWeight: '700' },
  lockedCard: { alignItems: 'center', gap: 8, padding: 20, borderRadius: 16, borderWidth: 1, borderColor: colors.warningBorder, backgroundColor: colors.warningSurface },
  lockedTitle: { color: colors.warningText, fontSize: 16, fontWeight: '800', textAlign: 'center' },
  lockedText: { color: colors.warningText, fontSize: 14, textAlign: 'center' },
  lockedHint: { color: colors.warningText, fontSize: 12, textAlign: 'center' },
  previewBanner: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 12, borderRadius: 12, backgroundColor: colors.control },
  previewText: { flex: 1, color: colors.text, fontSize: 13, lineHeight: 19, fontWeight: '600' },
  materialButton: { minHeight: 52, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  materialButtonText: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '700' },
  contentCard: { padding: 16, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  contentText: { color: colors.text, fontSize: 16, lineHeight: 25 },
  bottomBar: { backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  bottomRow: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: ELEARNING_GUTTER, paddingVertical: 12 },
  upNext: { paddingHorizontal: ELEARNING_GUTTER, paddingTop: 8, marginBottom: -6, color: colors.mutedText, fontSize: 12, fontWeight: '600' },
  navButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  navButtonDisabled: { backgroundColor: colors.control, borderColor: colors.control },
  primaryButton: { flex: 1, minWidth: 0, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 12, backgroundColor: ELEARNING_ACTION_GREEN, overflow: 'hidden' },
  primaryButtonText: { flexShrink: 1, color: '#ffffff', fontSize: 16, fontWeight: '800' },
});
