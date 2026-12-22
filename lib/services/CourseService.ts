import { readQuizSubmissionWindow } from '@/lib/utils/quizSubmissionWindow';
import { localCacheService } from '@/lib/services/LocalCacheService';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
  type QuerySnapshot,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth, db, storage } from '@/lib/firebaseConfig';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { firestoreBatchReadService } from './FirestoreBatchReadService';
import { nativeSessionService } from './NativeSessionService';
import { learnerPublicName } from './LearnerNameRules';
import { decodeVersionHistory, readPrerequisiteLinks } from './LearningDepthRules';
import { isAdministratorRecord, isStaffPreviewClaims, LEARNER_VIEW, lessonStaffView, readAssistantCohortIds, type LessonBodyAction, type LessonStaffView } from './LessonStaffViewRules';
import {
  decodeAppliedPenalty,
  decodeCohort,
  decodeGradeAppeal,
  decodeLatePenalty,
  decodeResubmission,
  decodeRubric,
  decodeRubricScores,
  decodeSessions,
  decodeSubmissionHistory,
} from './AssignmentPolicy';
import type { AssignmentFile, AssignmentSubmission, ContentReleaseTarget, Course, CourseVersionHistory, CourseAnnouncement, CourseAssignmentAttachment, CourseCohort, CourseCompletion, CourseNextStep, CourseReview, CourseCategory, CourseModule, CourseLesson, CourseQuizQuestion, CourseQuizQuestionType, CourseResource, CourseSession, CourseWorkspace, Enrollment, GradeAppeal, GradeRow, Gradebook, InstructorProfile, CxcSubject, LearningStats, QuizAttemptRecord, QuizAttemptResult, QuizAttemptSummary, QuizQuestionResult, SubmissionHistory } from '@/lib/types/course';

type Data = DocumentData;
type QueryDocument = QueryDocumentSnapshot<Data>;
/** The hub's data. `enrollments` is the learner's own record by course id (for "Continue learning"); it may be empty. */
export type LearningOverview = { courses: Course[]; enrollments: Map<string, Enrollment>; announcements: CourseAnnouncement[]; instructors: InstructorProfile[]; categories: CourseCategory[]; stats: LearningStats };
type MutationResponse = { id: string };
/** completeCourseLesson's reply: `score` is the attempt's percentage; `attempt` is the full marked attempt. */
type LessonCompletionResponse = { id: string; score?: number; attempt?: unknown };

/** LearningOverview as stored on the phone (a Map is saved as its entries). */
type CachedLearningOverview = Omit<LearningOverview, 'enrollments'> & { enrollments: [string, Enrollment][] };

const OVERVIEW_CACHE_NAMESPACE = 'eLearning';
const OVERVIEW_CACHE_KEY = 'overview';
const OVERVIEW_CACHE_SCHEMA = 1;
// Shown only as a head start while the fresh copy loads; a week-old copy is still better than a blank screen.
const OVERVIEW_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const COURSE_PAGE_SIZE = 100;
const MAX_COURSE_PAGES = 20;
// Lesson types the server writes for file lessons (CourseAuthoringService LESSON_TYPES); the app opens them as files.
const FILE_LESSON_TYPES = ['document', 'pdf', 'image', 'audio', 'file'];

/** Only active and completed enrollments open a course (dropped/suspended ones do not), matching the Firestore rules. */
export const isActiveEnrollment = (enrollment: Enrollment | null | undefined): boolean =>
  Boolean(enrollment && (enrollment.status === 'active' || enrollment.status === 'completed'));

export class CourseService {
  private static instance: CourseService;
  private constructor() {}
  private get database() { return db; }
  private readonly staffViews = new Map<string, Promise<LessonStaffView>>();
  public static getInstance(): CourseService { return this.instance ??= new CourseService(); }

  public async getOverview(userId: string): Promise<LearningOverview> {
    this.assertWebSession(userId);
    // Courses decide whether the page works at all; the learner's enrollments, announcements, tutors and categories are
    // extras that must not take the whole page down when one of them is refused (the website loads them the same way).
    // Announcements reuse the one enrollment read instead of reading the enrollments again.
    const enrollmentsRequest = this.optional('enrollments', this.getEnrollmentIndex(userId), new Map<string, Enrollment>());
    const [courses, enrollments, announcements, instructors, categories] = await Promise.all([
      this.getCourses(),
      enrollmentsRequest,
      enrollmentsRequest.then((index) => this.optional('announcements', this.getAnnouncementsFor([...index.values()]), [] as CourseAnnouncement[])),
      this.optional('instructors', this.getInstructors(), [] as InstructorProfile[]),
      this.optional('categories', this.getCategories(), [] as CourseCategory[]),
    ]);
    nativeSessionService.assertOwner(userId);
    return { courses, enrollments, announcements, instructors, categories, stats: this.getStats(courses) };
  }

  /**
   * The E-Learning home as last loaded on this phone, so it shows at once while the fresh copy loads (null when
   * there is none). Timestamps come back as plain { seconds } values, which the course types already accept.
   */
  public async getCachedOverview(userId: string): Promise<LearningOverview | null> {
    const cached = await localCacheService.read<CachedLearningOverview>(userId, OVERVIEW_CACHE_NAMESPACE, OVERVIEW_CACHE_KEY, OVERVIEW_CACHE_SCHEMA);
    if (!cached) return null;
    return { ...cached.data, enrollments: new Map(cached.data.enrollments) };
  }

  /** Keeps the E-Learning home for next time (see getCachedOverview). A failed save only means no head start. */
  public async cacheOverview(userId: string, overview: LearningOverview): Promise<void> {
    const data: CachedLearningOverview = { ...overview, enrollments: [...overview.enrollments.entries()] };
    await localCacheService.write(userId, OVERVIEW_CACHE_NAMESPACE, OVERVIEW_CACHE_KEY, data, { expiresAt: Date.now() + OVERVIEW_CACHE_TTL_MS, schemaVersion: OVERVIEW_CACHE_SCHEMA });
  }

  /**
   * The course the learner should continue: their most recently opened active enrollment that is not finished and is
   * still in the catalog, with its course. Null when there is none.
   */
  public continueLearning(courses: Course[], enrollments: Map<string, Enrollment>): { course: Course; enrollment: Enrollment } | null {
    const byId = new Map(courses.map((course) => [course.id, course]));
    const candidates = [...enrollments.values()]
      .filter((enrollment) => enrollment.status === 'active' && enrollment.progress < 100 && byId.has(enrollment.courseId))
      .sort((left, right) => this.activityTime(right) - this.activityTime(left));
    const enrollment = candidates[0];
    const course = enrollment ? byId.get(enrollment.courseId) : undefined;
    return enrollment && course ? { course, enrollment } : null;
  }

  private activityTime(enrollment: Enrollment): number {
    const read = (value: Enrollment['lastAccessed']): number => {
      if (!value) return 0;
      if (typeof value === 'string') return Date.parse(value) || 0;
      if (value instanceof Date) return value.getTime();
      if (typeof value.toDate === 'function') return value.toDate().getTime();
      return typeof value.seconds === 'number' ? value.seconds * 1000 : 0;
    };
    return read(enrollment.lastAccessed) || read(enrollment.enrolledAt);
  }

  /** Every published course, read in pages of 100 (the website loads the whole catalog too). */
  public async getCourses(category = 'All', searchQuery = ''): Promise<Course[]> {
    this.requireUserId();
    let docs: QueryDocument[] = [];
    let lastDocument: QueryDocument | undefined;
    for (let page = 0; page < MAX_COURSE_PAGES; page += 1) {
      const pageQuery = lastDocument
        ? query(collection(this.database, 'courses'), where('status', '==', 'published'), startAfter(lastDocument), limit(COURSE_PAGE_SIZE))
        : query(collection(this.database, 'courses'), where('status', '==', 'published'), limit(COURSE_PAGE_SIZE));
      const snapshot = await getDocs(pageQuery);
      docs = docs.concat(snapshot.docs);
      lastDocument = snapshot.docs.at(-1);
      if (snapshot.docs.length < COURSE_PAGE_SIZE || !lastDocument) break;
    }
    if (category !== 'All') {
      docs = docs.filter((item) => (item.data() as { category?: string }).category?.toLowerCase() === category.toLowerCase());
    }
    const search = searchQuery.trim().toLocaleLowerCase();
    return docs.map((item) => this.course(item.id, item.data()))
      .filter((item): item is Course => item !== null)
      .filter((item) => !search || [item.title, item.description, ...item.tags].some((value) => value.toLocaleLowerCase().includes(search)));
  }

  public async getCourse(courseId: string): Promise<Course | null> {
    this.requireUserId();
    const snapshot = await getDoc(doc(this.database, 'courses', courseId));
    const data = snapshot.data();
    return snapshot.exists() && data ? this.course(snapshot.id, data) : null;
  }

  public async getCourseCurriculum(courseId: string, access: 'preview' | 'enrolled'): Promise<CourseModule[]> {
    this.requireUserId();
    // Unpublished modules stay hidden from learners, like the website's getCourseModules (isPublished == true).
    const q = query(collection(this.database, 'courseModules'), where('courseId', '==', courseId), where('isPublished', '==', true), limit(100));
    let snapshot: QuerySnapshot<Data>;
    let resources: CourseResource[];
    try {
      [snapshot, resources] = await Promise.all([
        getDocs(q),
        access === 'enrolled' ? this.optional('resources', this.getCourseResources(courseId), [] as CourseResource[]) : Promise.resolve([] as CourseResource[]),
      ]);
    } catch (error: unknown) {
      // The outline of a course that is not published is refused by the rules; its staff get it from the server.
      const outline = access === 'enrolled' && this.isPermissionDenied(error) ? await this.getStaffCurriculum(courseId) : null;
      if (outline) return outline;
      throw error;
    }
    let lessonsRefused = false;
    const sortedDocs = [...snapshot.docs].sort((a, b) => this.integer(a.data().order) - this.integer(b.data().order));
    const values: (CourseModule | null)[] = await Promise.all(sortedDocs.map(async (moduleDocument): Promise<CourseModule | null> => {
      let lessonDocuments: QueryDocument[] = [];
      if (access === 'enrolled') {
        try {
          const lessonsSnap = await getDocs(query(collection(this.database, 'courseLessons'), where('courseId', '==', courseId), where('moduleId', '==', moduleDocument.id), limit(200)));
          lessonDocuments = [...lessonsSnap.docs].sort((a, b) => this.integer(a.data().order) - this.integer(b.data().order));
        } catch (error: unknown) {
          // The rules grant full lessons through enrollments/{uid}_{courseId}; an older auto-id enrollment is refused, so
          // show the preview lessons rather than failing the whole course page.
          console.warn('[CourseService.getCourseCurriculum] Enrolled lessons refused, showing previews:', error instanceof Error ? error.message : 'Unknown error');
          lessonsRefused = true;
          lessonDocuments = await this.getPreviewLessonDocuments(courseId, moduleDocument.id);
        }
      } else {
        lessonDocuments = await this.getPreviewLessonDocuments(courseId, moduleDocument.id);
      }
      const decodedLessons = lessonDocuments.map((item) => this.lesson(item.id, item.data()))
        .filter((item): item is CourseLesson => item !== null && item.isPublished !== false);
      return this.courseModule(moduleDocument.id, moduleDocument.data(), decodedLessons, resources);
    }));
    if (lessonsRefused) {
      // A platform administrator (or assistant) who is not enrolled is refused the full lesson list by the rules, which
      // have no administrator clause: the server builds the outline for the course's staff.
      const outline = await this.getStaffCurriculum(courseId);
      if (outline) return outline;
    }
    return values.filter((item): item is CourseModule => item !== null);
  }

  /**
   * The full outline from manageLearning course_outline (modules, lessons with held-back bodies, resources) for the
   * course's staff who are not in a staff preview session; the server rechecks the role. Null for everyone else and when
   * the server refuses or fails, so the caller keeps what the rules allow. Unpublished modules and lessons stay hidden.
   */
  public async getStaffCurriculum(courseId: string): Promise<CourseModule[] | null> {
    if (!auth.currentUser) return null;
    try {
      const view = await this.getLessonStaffView(courseId, '');
      if (!view.staff || view.staffPreview) return null;
      const outline = await this.manage<{ modules?: unknown; lessons?: unknown; resources?: unknown }>({ action: 'course_outline', courseId });
      const list = (value: unknown): Data[] => (Array.isArray(value) ? value.map((entry) => this.object(entry)).filter((entry): entry is Data => entry !== null) : []);
      const byOrder = (left: Data, right: Data): number => this.integer(left.order) - this.integer(right.order);
      const lessons = list(outline.lessons).sort(byOrder).map((item) => this.lesson(this.text(item.id), item))
        .filter((item): item is CourseLesson => item !== null && item.id !== '' && item.courseId === courseId && item.isPublished !== false);
      const resources = list(outline.resources).map((item) => this.resource(this.text(item.id), item))
        .filter((item): item is CourseResource => item !== null && item.id !== '')
        .sort((left, right) => left.order - right.order);
      return list(outline.modules).filter((item) => item.isPublished !== false && this.text(item.id) !== '').sort(byOrder)
        .map((item) => this.courseModule(this.text(item.id), item, lessons.filter((lesson) => lesson.moduleId === this.text(item.id)), resources))
        .filter((item): item is CourseModule => item !== null);
    } catch (error: unknown) {
      console.error('[CourseService.getStaffCurriculum] Error:', error instanceof Error ? error.message : 'Unknown error');
      return null;
    }
  }

  private courseModule(id: string, data: Data, lessons: CourseLesson[], resources: CourseResource[]): CourseModule | null {
    return this.text(data.courseId) && this.text(data.title) ? {
      id, courseId: this.text(data.courseId), title: this.text(data.title), description: this.optionalText(data.description),
      order: this.integer(data.order), isPublished: data.isPublished !== false, lessons,
      ...(this.timestamp(data.availableFrom) ? { availableFrom: this.timestamp(data.availableFrom) } : {}),
      resources: resources.filter((resource) => resource.moduleId === id),
    } satisfies CourseModule : null;
  }

  private isPermissionDenied(error: unknown): boolean {
    const code = this.object(error)?.code;
    return code === 'permission-denied' || code === 'firestore/permission-denied';
  }

  /** A course's module resources (courseResources; readable once enrolled). One query by courseId so the rules can check it. */
  public async getCourseResources(courseId: string): Promise<CourseResource[]> {
    this.requireUserId();
    const snapshot = await getDocs(query(collection(this.database, 'courseResources'), where('courseId', '==', courseId), limit(300)));
    return snapshot.docs.map((item) => this.resource(item.id, item.data()))
      .filter((item): item is CourseResource => item !== null)
      .sort((left, right) => left.order - right.order);
  }

  /** The learner's course workspace: the course, their enrollment, its modules (lessons + resources) and their submissions. */
  public async getCourseWorkspace(userId: string, courseId: string): Promise<CourseWorkspace | null> {
    this.assertWebSession(userId);
    const [course, enrollment] = await Promise.all([this.getCourse(courseId), this.getEnrollmentStatus(userId, courseId)]);
    if (!course) return null;
    const enrolled = isActiveEnrollment(enrollment);
    const [modules, submissions] = await Promise.all([
      // Course staff who are not enrolled (platform administrators, assistants) get the full outline from the server.
      enrolled ? this.getCourseCurriculum(courseId, 'enrolled')
        // The staff check and the preview load side by side, so a learner doesn't wait for one before the other.
        : Promise.all([this.getStaffCurriculum(courseId), this.getCourseCurriculum(courseId, 'preview')]).then(([outline, preview]) => outline ?? preview),
      enrolled ? this.optional('submissions', this.getMySubmissions(userId, courseId), new Map<string, AssignmentSubmission>()) : Promise.resolve(new Map<string, AssignmentSubmission>()),
    ]);
    nativeSessionService.assertOwner(userId);
    return { course, enrollment, modules, submissions };
  }

  /** The learner's assignment submissions in one course, keyed by lesson id. */
  public async getMySubmissions(userId: string, courseId: string): Promise<Map<string, AssignmentSubmission>> {
    this.assertWebSession(userId);
    const snapshot = await getDocs(query(collection(this.database, 'assignmentSubmissions'), where('studentId', '==', userId), where('courseId', '==', courseId), limit(200)));
    nativeSessionService.assertOwner(userId);
    const submissions = new Map<string, AssignmentSubmission>();
    snapshot.docs.forEach((item) => {
      const submission = this.submission(item.id, item.data());
      if (submission.lessonId) submissions.set(submission.lessonId, submission);
    });
    return submissions;
  }

  /** The learner's enrollments by course id, without loading the courses (for enrolled badges). */
  public async getEnrollmentIndex(userId: string): Promise<Map<string, Enrollment>> {
    this.assertWebSession(userId);
    const snapshot = await getDocs(query(collection(this.database, 'enrollments'), where('userId', '==', userId), limit(200)));
    nativeSessionService.assertOwner(userId);
    const index = new Map<string, Enrollment>();
    snapshot.docs.forEach((item) => {
      const enrollment = this.enrollment(item.id, item.data());
      // The deterministic {uid}_{courseId} document wins over an older auto-id duplicate.
      if (enrollment && (!index.has(enrollment.courseId) || item.id === userId + '_' + enrollment.courseId)) index.set(enrollment.courseId, enrollment);
    });
    return index;
  }

  /** The course's lessons in syllabus order (module order, then lesson order). */
  public flattenLessons(modules: CourseModule[]): CourseLesson[] {
    return modules.flatMap((courseModule) => courseModule.lessons ?? []);
  }

  /** The first lesson the learner has not completed (the website's "Next Up"), or null when all are done. */
  public nextLesson(modules: CourseModule[], enrollment: Enrollment | null): { lesson: CourseLesson; moduleTitle: string } | null {
    const completed = new Set(enrollment?.completedLessons ?? []);
    for (const courseModule of modules) {
      const lesson = (courseModule.lessons ?? []).find((candidate) => !completed.has(candidate.id));
      if (lesson) return { lesson, moduleTitle: courseModule.title };
    }
    return null;
  }

  /** Past its due date and not yet handed in or completed (web assignments/quizzes pages). */
  public isOverdue(lesson: CourseLesson, isDone: boolean, now = Date.now()): boolean {
    const due = lesson.dueDate ? Date.parse(lesson.dueDate) : NaN;
    return !isDone && Number.isFinite(due) && due < now;
  }

  /** Counts behind "4 of 9 done": every lesson, split into reading/video lessons, quizzes and assignments. */
  public completion(modules: CourseModule[], enrollment: Enrollment | null, submissions: Map<string, AssignmentSubmission> = new Map()): CourseCompletion {
    const completed = new Set(enrollment?.completedLessons ?? []);
    const empty = () => ({ total: 0, done: 0 });
    const result: CourseCompletion = { all: empty(), lessons: empty(), quizzes: empty(), assignments: empty() };
    this.flattenLessons(modules).forEach((lesson) => {
      const isDone = completed.has(lesson.id) || (lesson.type === 'assignment' && submissions.has(lesson.id));
      const part = lesson.type === 'quiz' ? result.quizzes : lesson.type === 'assignment' ? result.assignments : result.lessons;
      part.total += 1;
      result.all.total += 1;
      if (isDone) { part.done += 1; result.all.done += 1; }
    });
    return result;
  }

  /**
   * Overdue quiz or assignment first (it is the one with a consequence), then the next unfinished lesson in syllabus
   * order, then "finished" or "empty".
   */
  public nextStep(modules: CourseModule[], enrollment: Enrollment | null, submissions: Map<string, AssignmentSubmission> = new Map(), now = Date.now()): CourseNextStep {
    const completed = new Set(enrollment?.completedLessons ?? []);
    const isDone = (lesson: CourseLesson) => completed.has(lesson.id) || (lesson.type === 'assignment' && submissions.has(lesson.id));
    for (const courseModule of modules) {
      const overdue = (courseModule.lessons ?? []).find((lesson) => (lesson.type === 'quiz' || lesson.type === 'assignment') && this.isOverdue(lesson, isDone(lesson), now));
      if (overdue) return { kind: 'overdue', lesson: overdue, moduleTitle: courseModule.title };
    }
    for (const courseModule of modules) {
      const lesson = (courseModule.lessons ?? []).find((candidate) => !isDone(candidate));
      if (lesson) return { kind: 'lesson', lesson, moduleTitle: courseModule.title };
    }
    return this.flattenLessons(modules).length > 0 ? { kind: 'finished' } : { kind: 'empty' };
  }

  /**
   * The learner's quizzes and assignments with what counts for each: the best quiz attempt (enrollment.quizSummary,
   * kept by the server; older attempts fall back to courseProgress scores) and a graded assignment's score out of its
   * points. The average is over scored items only and is labelled that way on screen; it is not a course grade.
   */
  public gradebook(modules: CourseModule[], enrollment: Enrollment | null, submissions: Map<string, AssignmentSubmission>, legacyScores: Map<string, number> = new Map(), now = Date.now()): Gradebook {
    const completed = new Set(enrollment?.completedLessons ?? []);
    const rows: GradeRow[] = [];
    modules.forEach((courseModule) => (courseModule.lessons ?? []).forEach((lesson) => {
      if (lesson.type === 'quiz') {
        const summary = enrollment?.quizSummary?.[lesson.id];
        const legacy = legacyScores.get(lesson.id);
        const attempts = summary?.attempts ?? (legacy !== undefined ? 1 : 0);
        const percent = summary?.bestPercent ?? legacy ?? null;
        const isDone = attempts > 0 || completed.has(lesson.id);
        rows.push({
          lessonId: lesson.id, title: lesson.title, moduleTitle: courseModule.title, kind: 'quiz',
          status: isDone ? 'attempted' : this.isOverdue(lesson, false, now) ? 'overdue' : 'not_started',
          percent: percent === null ? null : Math.round(percent), attempts, latestPercent: summary?.latestPercent ?? null,
          maxAttempts: lesson.maxAttempts ?? null, dueDate: lesson.dueDate,
        });
        return;
      }
      if (lesson.type !== 'assignment') return;
      const submission = submissions.get(lesson.id);
      const maxScore = submission?.maxScore ?? lesson.points;
      const isGraded = submission?.status === 'graded' && typeof submission.score === 'number';
      const percent = isGraded && maxScore && maxScore > 0 && submission.score !== undefined ? Math.round((submission.score / maxScore) * 100) : null;
      rows.push({
        lessonId: lesson.id, title: lesson.title, moduleTitle: courseModule.title, kind: 'assignment',
        status: isGraded ? 'graded' : submission || completed.has(lesson.id) ? 'submitted' : this.isOverdue(lesson, false, now) ? 'overdue' : 'not_started',
        percent, attempts: 0, latestPercent: null, maxAttempts: null, dueDate: lesson.dueDate,
        ...(isGraded && submission.score !== undefined ? { score: submission.score } : {}), ...(maxScore !== undefined ? { maxScore } : {}),
        ...(isGraded && submission.feedback ? { feedback: submission.feedback } : {}),
      });
    }));
    const scored = rows.filter((row) => row.percent !== null).map((row) => row.percent ?? 0);
    return { rows, scoredCount: scored.length, averagePercent: scored.length ? Math.round(scored.reduce((total, value) => total + value, 0) / scored.length) : null };
  }

  /** Hub numbers like the website's: published courses, learners across them and the average of rated courses. */
  public getStats(courses: Course[]): LearningStats {
    const rated = courses.filter((course) => course.rating > 0);
    return {
      totalCourses: courses.length,
      totalLearners: courses.reduce((total, course) => total + course.enrolledStudents, 0),
      averageRating: rated.length ? rated.reduce((total, course) => total + course.rating, 0) / rated.length : 0,
    };
  }

  private async getPreviewLessonDocuments(courseId: string, moduleId: string): Promise<QueryDocument[]> {
    const [previewSnapshot, legacyFreeSnapshot] = await Promise.all([
      getDocs(query(collection(this.database, 'courseLessons'), where('courseId', '==', courseId), where('moduleId', '==', moduleId), where('isPreview', '==', true), limit(50))),
      getDocs(query(collection(this.database, 'courseLessons'), where('courseId', '==', courseId), where('moduleId', '==', moduleId), where('isFree', '==', true), limit(50))),
    ]);
    const uniqueDocuments = new Map<string, QueryDocument>();
    [...previewSnapshot.docs, ...legacyFreeSnapshot.docs].forEach((lessonDocument) => uniqueDocuments.set(lessonDocument.id, lessonDocument));
    return [...uniqueDocuments.values()].sort((leftDocument, rightDocument) => this.integer(leftDocument.data().order) - this.integer(rightDocument.data().order));
  }

  public async getEnrollmentStatus(userId: string, courseId: string): Promise<Enrollment | null> {
    this.assertWebSession(userId);
    // The enrollments rule reads resource.data, so reading a missing enrollment (an instructor, assistant or administrator
    // who is not enrolled) is refused rather than "not found": treat that as no enrollment and fall back to the query below.
    const snapshot = await getDoc(doc(this.database, 'enrollments', userId + '_' + courseId)).catch((error: unknown) => {
      if (this.isPermissionDenied(error)) return null;
      throw error;
    });
    nativeSessionService.assertOwner(userId);
    const data = snapshot?.data();
    if (snapshot?.exists() && data) return this.enrollment(snapshot.id, data);
    // Older website enrollments have auto ids (scripts/migrateEnrollmentIds.ts on the web moves them); find those by field.
    const legacySnapshot = await getDocs(query(collection(this.database, 'enrollments'), where('userId', '==', userId), where('courseId', '==', courseId), limit(1)));
    nativeSessionService.assertOwner(userId);
    const legacyDocument = legacySnapshot.docs[0];
    return legacyDocument ? this.enrollment(legacyDocument.id, legacyDocument.data()) : null;
  }

  /**
   * Enrolls through enrollInCourse. `cohortId` also puts the learner in that open class in the same server transaction
   * (a course whose instructor requires a class refuses enrollment without one).
   */
  public async enrollInCourse(userId: string, courseId: string, operationId = userId + '_' + courseId, cohortId = ''): Promise<Enrollment> {
    await nativeSessionService.ensure(userId);
    await httpsCallable<{ courseId: string; operationId: string; cohortId?: string }, MutationResponse>(getFunctions(app), 'enrollInCourse')({ courseId, operationId, ...(cohortId ? { cohortId } : {}) });
    const value = await this.getEnrollmentStatus(userId, courseId);
    if (!value) throw new Error('Enrollment could not be confirmed.');
    return value;
  }

  // ── Classes (cohorts), sessions and grade reviews ──

  /** The course's classes, soonest first (courseCohorts; readable for a published course, no learner data in them). */
  public async getCohorts(courseId: string): Promise<CourseCohort[]> {
    this.requireUserId();
    const snapshot = await getDocs(query(collection(this.database, 'courseCohorts'), where('courseId', '==', courseId), limit(50)));
    return snapshot.docs.map((item) => decodeCohort(item.data(), item.id))
      .filter((item): item is CourseCohort => item !== null)
      .sort((left, right) => (left.startsAt ?? '9999').localeCompare(right.startsAt ?? '9999') || left.name.localeCompare(right.name));
  }

  /** An enrolled learner without a class joins an open one (join_cohort). Moving between classes goes through the instructor. */
  public async joinCohort(courseId: string, cohortId: string): Promise<void> {
    await this.manage({ action: 'join_cohort', courseId, cohortId });
  }

  /** Upcoming sessions the learner may see: whole-course ones and their own class's (course_sessions). */
  public async getUpcomingSessions(courseId: string): Promise<CourseSession[]> {
    const result = await this.manage<{ sessions?: unknown }>({ action: 'course_sessions', courseId });
    return decodeSessions(result.sessions);
  }

  /** Every version, published grade and review request of the learner's own submission (submission_history). */
  public async getSubmissionHistory(submissionId: string): Promise<SubmissionHistory> {
    return decodeSubmissionHistory(await this.manage({ action: 'submission_history', submissionId }));
  }

  /** Asks for a review of a published grade; one request per graded version. A retry with the same reason returns the same request. */
  public async requestGradeReview(submissionId: string, reason: string): Promise<GradeAppeal> {
    const result = await this.manage<{ appeal?: unknown }>({ action: 'request_grade_review', submissionId, reason: reason.trim() });
    const appeal = decodeGradeAppeal(result.appeal);
    if (!appeal) throw new Error('The review request was not confirmed. Pull down to refresh.');
    return appeal;
  }

  public async withdrawGradeReview(appealId: string): Promise<void> {
    await this.manage({ action: 'withdraw_grade_review', appealId });
  }

  /** The course's version history (newest first, at most 20) for an enrolled learner or the course's staff. */
  public async getCourseVersions(courseId: string): Promise<CourseVersionHistory> {
    return decodeVersionHistory(await this.manage<{ [field: string]: unknown }>({ action: 'course_versions', courseId }));
  }

  /** The instructor publishes a correction: a new version with a public change note (up to 500 characters). */
  public async publishCourseCorrection(courseId: string, changeNote: string): Promise<number> {
    return (await this.manage<{ version: number }>({ action: 'publish_course_correction', courseId, changeNote })).version;
  }

  /** Sets (ISO date-time) or clears (null) when a module or lesson opens for learners. */
  public async setContentRelease(courseId: string, target: ContentReleaseTarget, targetId: string, availableFrom: string | null): Promise<string | null> {
    return (await this.manage<{ availableFrom: string | null }>({ action: 'set_content_release', courseId, target, targetId, availableFrom })).availableFrom;
  }

  /**
   * The body of a timed lesson held back until its opening (lesson.bodyGated): text, file link, transcript, captions,
   * attachments and quiz questions, from manageLearning lesson_body. The server returns it to the course's staff, and to
   * enrolled learners once the lesson has opened (it then also puts it back on the lesson). Decoded like a lesson, so quiz
   * questions never carry an answer key. `lesson_body_preview` is the read-only read for course staff, and the only one a
   * staff preview session may make; it never moves a body back.
   */
  public async getLessonBody(lesson: CourseLesson, action: LessonBodyAction = 'lesson_body'): Promise<CourseLesson> {
    const response = await this.manage<{ body?: unknown }>({ action, courseId: lesson.courseId, lessonId: lesson.id });
    const body = this.object(response.body) ?? {};
    const decoded = this.lesson(lesson.id, { ...body, courseId: lesson.courseId, moduleId: lesson.moduleId, title: lesson.title, type: lesson.type });
    const merged: CourseLesson = { ...lesson };
    delete merged.bodyGated;
    if (!decoded) return merged;
    const fields = ['content', 'contentHtml', 'transcript', 'captionsUrl', 'mediaUrl', 'quizQuestions', 'attachments'] as const;
    for (const field of fields) {
      const value = decoded[field];
      const present = Array.isArray(value) ? value.length > 0 : value !== undefined;
      if (present) Object.assign(merged, { [field]: value });
    }
    return merged;
  }

  /**
   * The reader's role in one course for timed lessons and held resources (display only; the server decides): owner,
   * administrator, assistant of any class, or learner, and whether this is a staff preview session. Cached per account
   * and course while the app runs.
   */
  public async getLessonStaffView(courseId: string, instructorId: string): Promise<LessonStaffView> {
    const user = auth.currentUser;
    if (!user || !courseId) return LEARNER_VIEW;
    const key = JSON.stringify([user.uid, courseId, instructorId]);
    const cached = this.staffViews.get(key);
    if (cached) return cached;
    const readOptional = async (path: string): Promise<Data | undefined> => {
      try {
        return (await getDoc(doc(this.database, path))).data();
      } catch {
        // A record the rules do not show this reader (no assistant record, for example) means "not staff" here.
        return undefined;
      }
    };
    const loading = (async () => {
      const [profile, staff, token] = await Promise.all([
        readOptional(`users/${user.uid}`), readOptional(`courseStaff/${courseId}_${user.uid}`), user.getIdTokenResult().catch(() => null),
      ]);
      return lessonStaffView({
        userId: user.uid, instructorId, admin: isAdministratorRecord(profile), assistantCohortIds: readAssistantCohortIds(staff, user.uid),
        staffPreview: isStaffPreviewClaims(token?.claims),
      });
    })();
    this.staffViews.set(key, loading);
    loading.catch((error: unknown) => {
      this.staffViews.delete(key);
      console.error('[CourseService.getLessonStaffView] Error:', error instanceof Error ? error.message : 'Unknown error');
    });
    return loading;
  }

  /** A held resource's link, signed by media_link from its private record (staff before the opening, anyone after). */
  public async getHeldResourceLink(resourceId: string): Promise<string> {
    const link = await this.manage<{ url?: unknown }>({ action: 'media_link', kind: 'resource', resourceId });
    const url = typeof link.url === 'string' ? link.url : '';
    if (!url) throw new Error('An authorized media link is unavailable.');
    return url;
  }

  private async manage<Result = unknown>(request: { action: string } & { [field: string]: unknown }): Promise<Result> {
    const userId = this.requireUserId();
    await nativeSessionService.ensure(userId);
    const result = await httpsCallable<typeof request, Result>(getFunctions(app), 'manageLearning')(request);
    nativeSessionService.assertOwner(userId);
    return result.data;
  }

  public async getMyEnrollments(userId: string): Promise<Enrollment[]> {
    this.assertWebSession(userId);
    const snapshot = await getDocs(query(collection(this.database, 'enrollments'), where('userId', '==', userId), limit(100)));
    // enrolledAt is a Firestore Timestamp; String(timestamp) is not a parseable date, so read it through timestamp().
    const enrolledAtMillis = (data: Data): number => Date.parse(this.timestamp(data.enrolledAt) ?? '') || 0;
    const sortedDocs = [...snapshot.docs].sort((leftDocument, rightDocument) => enrolledAtMillis(rightDocument.data()) - enrolledAtMillis(leftDocument.data()));
    const values = await Promise.all(sortedDocs.map(async (item) => {
      const enrollment = this.enrollment(item.id, item.data());
      if (!enrollment) return null;
      const course = await this.getCourse(enrollment.courseId);
      return course ? { ...enrollment, course } : enrollment;
    }));
    nativeSessionService.assertOwner(userId);
    return values.filter((item): item is Enrollment => item !== null);
  }

  /** The learner's scored lessons in a course (courseProgress: moduleId holds the lesson id), as lessonId -> score. */
  public async getLessonScores(userId: string, courseId: string): Promise<Map<string, number>> {
    this.assertWebSession(userId);
    const snapshot = await getDocs(query(collection(this.database, 'courseProgress'), where('userId', '==', userId), where('courseId', '==', courseId), limit(200)));
    nativeSessionService.assertOwner(userId);
    const scores = new Map<string, number>();
    snapshot.docs.forEach((item) => {
      const data = item.data();
      if (typeof data.score === 'number' && Number.isFinite(data.score) && this.text(data.moduleId)) scores.set(this.text(data.moduleId), Math.round(data.score));
    });
    return scores;
  }

  /** Published reviews of a course, newest first (courseReviews; readable while the course is published). */
  public async getReviews(courseId: string): Promise<CourseReview[]> {
    this.requireUserId();
    const snapshot = await getDocs(query(collection(this.database, 'courseReviews'), where('courseId', '==', courseId), limit(50)));
    // Newer reviews carry authorDisplayName, which the server worked out from the account (a full name for adults,
    // "First L." for student accounts and anyone under 18) and is shown as stored. Older reviews only have the name in
    // `title`, which may be an email address: for those the reviewer's profile decides (LearnerNameRules), never an email.
    const storedName = (data: Data): string => {
      const name = this.text(data.authorDisplayName);
      return name && !name.includes('@') ? name : '';
    };
    const reviewerIds = [...new Set(snapshot.docs.filter((item) => !storedName(item.data())).map((item) => this.text(item.data().userId)).filter(Boolean))];
    const profiles = reviewerIds.length
      ? await this.optional('reviewers', firestoreBatchReadService.getDocumentsByIds('users', reviewerIds), new Map<string, Data>())
      : new Map<string, Data>();
    return snapshot.docs.flatMap((item): CourseReview[] => {
      const data = item.data();
      const rating = this.integer(data.rating);
      if (rating < 1 || rating > 5) return [];
      const userId = this.text(data.userId);
      const reviewerName = storedName(data) || learnerPublicName(profiles.get(userId), this.text(data.title));
      return [{ id: item.id, userId, reviewerName, rating, comment: this.text(data.comment), createdAt: this.timestamp(data.createdAt) }];
    }).sort((left, right) => (right.createdAt ?? '').localeCompare(left.createdAt ?? ''));
  }

  /** Rates a course through manageLearning (add_review), the same server action the website uses; one review per learner. */
  public async addReview(courseId: string, rating: number, comment: string): Promise<void> {
    const userId = this.requireUserId();
    await nativeSessionService.ensure(userId);
    await httpsCallable<{ action: 'add_review'; courseId: string; rating: number; comment: string }, { reviewId: string }>(getFunctions(app), 'manageLearning')({
      action: 'add_review', courseId, rating, comment: comment.trim(),
    });
    nativeSessionService.assertOwner(userId);
  }

  /** The learner's own submission for an assignment lesson, if any (readable by the student and the course owner). */
  public async getMySubmission(userId: string, lessonId: string): Promise<AssignmentSubmission | null> {
    this.assertWebSession(userId);
    const snapshot = await getDocs(query(collection(this.database, 'assignmentSubmissions'), where('studentId', '==', userId), where('lessonId', '==', lessonId), limit(1)));
    nativeSessionService.assertOwner(userId);
    const item = snapshot.docs[0];
    return item ? this.submission(item.id, item.data()) : null;
  }

  /**
   * The learner's submission. Grade fields are read only once the grade is published (status 'graded'): older records
   * can still carry a draft score, and a learner must never see a grade the instructor has not released.
   */
  private submission(id: string, data: Data): AssignmentSubmission {
    const isGraded = data.status === 'graded';
    const appealStatus = data.appealStatus === 'open' || data.appealStatus === 'upheld' || data.appealStatus === 'adjusted' || data.appealStatus === 'withdrawn' ? data.appealStatus : undefined;
    const latePenalty = isGraded ? decodeAppliedPenalty(data.latePenalty) : null;
    const rubricScores = isGraded ? decodeRubricScores(data.rubricScores) : [];
    return {
      id, lessonId: this.optionalText(data.lessonId), status: isGraded ? 'graded' : 'submitted', textResponse: this.text(data.textResponse), files: this.files(data.files),
      score: isGraded && typeof data.score === 'number' ? data.score : undefined, maxScore: typeof data.maxScore === 'number' ? data.maxScore : undefined,
      feedback: isGraded ? this.optionalText(data.feedback) : undefined, submittedAt: this.timestamp(data.submittedAt ?? data.createdAt),
      version: Math.max(1, this.integer(data.version) || 1), isLate: data.isLate === true, lateDays: this.integer(data.lateDays), resubmissionsUsed: this.integer(data.resubmissionsUsed),
      ...(appealStatus ? { appealStatus } : {}),
      ...(isGraded && typeof data.rawScore === 'number' ? { rawScore: data.rawScore } : {}),
      ...(latePenalty ? { latePenalty } : {}),
      ...(rubricScores.length > 0 ? { rubricScores } : {}),
      ...(isGraded && this.timestamp(data.gradedAt) ? { gradedAt: this.timestamp(data.gradedAt) } : {}),
    };
  }

  private files(value: unknown, includeSourceIndex = false): CourseAssignmentAttachment[] {
    return Array.isArray(value) ? value.flatMap((file: unknown, sourceIndex): CourseAssignmentAttachment[] => {
      const entry = this.object(file);
      return entry && this.text(entry.url) ? [{
        name: this.text(entry.name) || 'Attachment',
        url: this.text(entry.url),
        size: this.integer(entry.size),
        ...(includeSourceIndex ? { sourceIndex } : {}),
      }] : [];
    }) : [];
  }

  /** Uploads one attachment to assignment-submissions/{uid}/{lessonId}/, the folder the server accepts attachments from. */
  public async uploadAssignmentFile(lessonId: string, file: { uri: string; name: string; mimeType?: string; size?: number }): Promise<AssignmentFile> {
    const userId = this.requireUserId();
    const blob = await (await fetch(file.uri)).blob();
    const safeName = file.name.replace(/[^A-Za-z0-9._-]+/g, '_').slice(-120) || 'attachment';
    const fileReference = ref(storage, `assignment-submissions/${userId}/${lessonId}/${Date.now()}_${safeName}`);
    await uploadBytes(fileReference, blob, { contentType: file.mimeType || blob.type || 'application/octet-stream' });
    return { name: file.name, url: await getDownloadURL(fileReference), size: file.size ?? blob.size };
  }

  /**
   * Hands an assignment in through manageLearning (submit_assignment), as the website does. The server enforces the due
   * date and late policy, keeps every hand-in as a version, and after a published grade accepts a new version only when
   * the assignment allows resubmissions. Repeating the same request changes the ungraded version, so a retry is safe.
   */
  public async submitAssignment(courseId: string, lessonId: string, textResponse: string, files: AssignmentFile[]): Promise<{ submissionId: string; version: number; isLate: boolean }> {
    const result = await this.manage<{ submissionId?: unknown; version?: unknown; isLate?: unknown }>({
      action: 'submit_assignment', courseId, lessonId, textResponse: textResponse.trim(), files,
    });
    return { submissionId: this.text(result.submissionId), version: Math.max(1, this.integer(result.version) || 1), isLate: result.isLate === true };
  }

  /**
   * Submits one quiz attempt with answers aligned by question index, exactly like the website quiz page: the chosen option
   * index, or -1 when skipped or for a short-answer question. The server marks it with its own key, records the attempt
   * and returns it with the feedback the quiz releases. Reuse the same operationId to retry after a lost connection: the
   * server then returns the same attempt instead of recording a second one.
   */
  public async submitQuiz(enrollmentId: string, lessonId: string, answers: number[], operationId: string): Promise<QuizAttemptResult | null> {
    const userId = this.requireUserId();
    await nativeSessionService.ensure(userId);
    const result = await httpsCallable<{ enrollmentId: string; lessonId: string; operationId: string; answers: number[] }, LessonCompletionResponse>(getFunctions(app), 'completeCourseLesson')({
      enrollmentId, lessonId, operationId, answers,
    });
    nativeSessionService.assertOwner(userId);
    return this.quizAttempt(result.data.attempt);
  }

  /** The learner's own attempts at one quiz, newest first (quizAttempts; at most 20, readable by the learner and the instructor). */
  public async getMyQuizAttempts(userId: string, lessonId: string): Promise<QuizAttemptRecord[]> {
    this.assertWebSession(userId);
    const snapshot = await getDocs(query(collection(this.database, 'quizAttempts'), where('userId', '==', userId), where('lessonId', '==', lessonId), orderBy('submittedAt', 'desc'), limit(20)));
    nativeSessionService.assertOwner(userId);
    return snapshot.docs.map((item) => {
      const data = item.data();
      return { id: item.id, attemptNumber: this.integer(data.attemptNumber), percent: this.finiteOrNull(data.percent), submittedAt: this.timestamp(data.submittedAt) };
    });
  }

  /** "Unlimited attempts", "3 attempts allowed", "1 of 3 attempts used", "All 3 attempts used". */
  public attemptAllowanceText(attemptsUsed: number, maxAttempts: number | null | undefined): string {
    if (typeof maxAttempts !== 'number' || maxAttempts <= 0) return attemptsUsed > 0 ? `${attemptsUsed} ${attemptsUsed === 1 ? 'attempt' : 'attempts'} so far · unlimited` : 'Unlimited attempts';
    if (attemptsUsed <= 0) return maxAttempts === 1 ? 'One attempt allowed' : `${maxAttempts} attempts allowed`;
    if (attemptsUsed >= maxAttempts) return maxAttempts === 1 ? 'Your one attempt is used' : `All ${maxAttempts} attempts used`;
    return `${attemptsUsed} of ${maxAttempts} attempts used`;
  }

  public isAttemptLimitReached(attemptsUsed: number, maxAttempts: number | null | undefined): boolean {
    return typeof maxAttempts === 'number' && maxAttempts > 0 && attemptsUsed >= maxAttempts;
  }

  /** The attempt in a completeCourseLesson response, or null when there is none (a quiz without questions). */
  public quizAttempt(value: unknown): QuizAttemptResult | null {
    const source = this.object(value);
    if (!source || !this.text(source.id)) return null;
    const results = Array.isArray(source.results) ? source.results.flatMap((entry: unknown): QuizQuestionResult[] => {
      const item = this.object(entry);
      if (!item || !this.text(item.questionId)) return [];
      const correctIndex = this.finiteOrNull(item.correctIndex);
      const explanation = this.optionalText(item.explanation);
      return [{
        questionId: this.text(item.questionId), index: this.integer(item.index), scored: item.scored === true, correct: item.correct === true,
        chosenIndex: Math.floor(this.finiteOrNull(item.chosenIndex) ?? -1), points: this.number(item.points), earned: this.number(item.earned),
        ...(correctIndex !== null ? { correctIndex } : {}), ...(explanation ? { explanation } : {}),
      }];
    }) : undefined;
    const maxAttempts = this.finiteOrNull(source.maxAttempts);
    const remaining = this.finiteOrNull(source.attemptsRemaining);
    return {
      id: this.text(source.id), attemptNumber: this.integer(source.attemptNumber), score: this.number(source.score), maxScore: this.number(source.maxScore),
      percent: this.finiteOrNull(source.percent), correctCount: this.integer(source.correctCount), markableCount: this.integer(source.markableCount),
      feedbackReleased: source.feedbackReleased === true && results !== undefined, ...(results ? { results } : {}),
      attemptsUsed: this.integer(source.attemptsUsed), maxAttempts: maxAttempts === null ? null : Math.floor(maxAttempts),
      attemptsRemaining: remaining === null ? null : this.integer(remaining), bestPercent: this.finiteOrNull(source.bestPercent), submittedAt: this.text(source.submittedAt),
    };
  }

  public async markLessonCompleted(enrollmentId: string, lessonId: string, _totalLessonsCount: number): Promise<void> {
    const userId = this.requireUserId();
    await nativeSessionService.ensure(userId);
    await httpsCallable<{ enrollmentId: string; lessonId: string; operationId: string }, MutationResponse>(getFunctions(app), 'completeCourseLesson')({
      enrollmentId, lessonId, operationId: enrollmentId + '_' + lessonId,
    });
    nativeSessionService.assertOwner(userId);
  }

  public async getAnnouncements(userId: string): Promise<CourseAnnouncement[]> {
    return this.getAnnouncementsFor([...(await this.getEnrollmentIndex(userId)).values()]);
  }

  /** Announcements of the learner's active courses (at most 10 courses, 5 each), from enrollments already read. */
  private async getAnnouncementsFor(enrollments: Enrollment[]): Promise<CourseAnnouncement[]> {
    const courseIds = [...new Set(enrollments.filter((item) => isActiveEnrollment(item)).map((item) => item.courseId))].slice(0, 10);
    if (!courseIds.length) return [];
    // One equality query per course: the rules can only prove access course by course, so a single `in` query is refused
    // as soon as one of the courses is not readable.
    const perCourse = await Promise.all(courseIds.map((courseId) => this.optional('announcements:' + courseId,
      // Newest first on the server (index courseId + createdAt), so the latest five are the ones shown.
      getDocs(query(collection(this.database, 'courseAnnouncements'), where('courseId', '==', courseId), orderBy('createdAt', 'desc'), limit(5)))
        .then((snapshot) => snapshot.docs.map((item) => this.announcement(item.id, item.data())).filter((item): item is CourseAnnouncement => item !== null)),
      [] as CourseAnnouncement[])));
    return perCourse.flat();
  }

  private async optional<Value>(label: string, request: Promise<Value>, fallback: Value): Promise<Value> {
    try {
      return await request;
    } catch (error: unknown) {
      console.warn('[CourseService.optional] ' + label + ' unavailable:', error instanceof Error ? error.message : 'Unknown error');
      return fallback;
    }
  }

  public async getInstructors(): Promise<InstructorProfile[]> {
    this.requireUserId();
    const snapshot = await getDocs(query(collection(this.database, 'instructors'), where('isVerified', '==', true), limit(20)));
    const instructors = snapshot.docs
      .map((item) => this.instructor(item.id, item.data()))
      .filter((item): item is InstructorProfile => item !== null)
      .sort((left, right) => right.totalStudents - left.totalStudents);
    // Some instructors have more than one profile document; list each person once (the busiest profile wins).
    const seenNames = new Set<string>();
    return instructors.filter((instructor) => {
      const key = instructor.name.toLowerCase();
      if (seenNames.has(key)) return false;
      seenNames.add(key);
      return true;
    });
  }

  public async getCategories(): Promise<CourseCategory[]> {
    this.requireUserId();
    const snapshot = await getDocs(query(collection(this.database, 'courseCategories'), where('isActive', '==', true), limit(100)));
    const sorted = [...snapshot.docs].sort((a, b) => this.integer(a.data().order) - this.integer(b.data().order));
    return sorted.map((item) => this.category(item.id, item.data())).filter((item): item is CourseCategory => item !== null);
  }

  public async getCxcSubjects(): Promise<CxcSubject[]> {
    this.requireUserId();
    const snapshot = await getDocs(query(collection(this.database, 'cxcSubjects'), where('published', '==', true), limit(100)));
    const sorted = [...snapshot.docs].sort((a, b) => this.text(a.data().title).localeCompare(this.text(b.data().title)));
    const subjects = sorted.map((item) => this.cxc(item.id, item.data())).filter((item): item is CxcSubject => item !== null);
    return Promise.all(subjects.map(async (subject) => {
      const papers = await getDocs(query(collection(this.database, 'cxcPapers'), where('subjectId', '==', subject.id), where('published', '==', true), limit(100)));
      const sortedPapers = [...papers.docs].sort((a, b) => this.integer(b.data().year) - this.integer(a.data().year));
      return { ...subject, papers: sortedPapers.map((paper) => {
        const data = paper.data();
        return { year: this.integer(data.year), paperNumber: this.integer(data.paperNumber), title: this.text(data.title), url: this.optionalText(data.url) };
      }).filter((paper) => paper.year > 0 && paper.paperNumber > 0 && Boolean(paper.title)) };
    }));
  }

  private course(id: string, data: Data): Course | null {
    const instructor = this.object(data.instructor);
    const level = data.level === 'beginner' || data.level === 'intermediate' || data.level === 'advanced' ? data.level : null;
    // Archived and (soft) deleted courses reach only their enrolled learners (the rules), who keep read access.
    const status = data.status === 'published' || data.status === 'archived' || data.status === 'deleted' ? data.status : null;
    if (!level || !status || !this.text(data.title) || !this.text(data.description) || !this.text(data.category) || !instructor || !this.text(instructor.id) || !this.text(instructor.name)) return null;
    return { id, title: this.text(data.title), description: this.text(data.description), shortDescription: this.optionalText(data.shortDescription),
      // Older course documents still carry the instructor's email; it is never decoded or shown.
      instructor: { id: this.text(instructor.id), name: this.text(instructor.name), avatar: this.optionalText(instructor.avatar), role: this.optionalText(instructor.role) },
      category: this.text(data.category), subcategory: this.optionalText(data.subcategory), level, duration: this.number(data.duration), price: this.number(data.price),
      image: this.text(data.image), thumbnail: this.optionalText(data.thumbnail), rating: this.number(data.rating), totalRatings: this.integer(data.totalRatings),
      enrolledStudents: this.integer(data.enrolledStudents), status, isPublic: data.isPublic !== false, tags: this.textList(data.tags),
      prerequisites: this.textList(data.prerequisites), prerequisiteCourses: readPrerequisiteLinks(data.prerequisiteCourses), learningObjectives: this.textList(data.learningObjectives), featured: data.featured === true,
      difficulty: this.integer(data.difficulty), language: this.optionalText(data.language), cohortRequired: data.cohortRequired === true,
      ...(this.number(data.estimatedEffortHours) > 0 ? { estimatedEffortHours: this.number(data.estimatedEffortHours) } : {}),
      ...(typeof data.version === 'number' && Number.isInteger(data.version) && data.version >= 1 ? { version: data.version } : {}),
      ...(this.text(data.versionChangeNote) ? { versionChangeNote: this.text(data.versionChangeNote) } : {}),
      createdAt: this.timestamp(data.createdAt), updatedAt: this.timestamp(data.updatedAt) };
  }
  private enrollment(id: string, data: Data): Enrollment | null {
    const status = data.status === 'active' || data.status === 'completed' || data.status === 'dropped' || data.status === 'suspended' ? data.status : null;
    if (!status || !this.text(data.userId) || !this.text(data.courseId)) return null;
    return { id, userId: this.text(data.userId), courseId: this.text(data.courseId), enrolledAt: this.timestamp(data.enrolledAt) ?? 'Date unavailable',
      status, progress: Math.max(0, Math.min(100, this.number(data.progress))), lastAccessed: this.timestamp(data.lastAccessed),
      // Both names hold completed lesson ids (website: completedModules); merge them like the website and the server do.
      completedLessons: [...new Set([...this.textList(data.completedLessons), ...this.textList(data.completedModules)])], certificateIssued: data.certificateIssued === true,
      certificateUrl: this.optionalText(data.certificateUrl), certificateCode: this.optionalText(data.certificateCode), quizSummary: this.quizSummaries(data.quizSummary),
      ...(this.text(data.cohortId) ? { cohortId: this.text(data.cohortId) } : {}),
      ...(typeof data.courseVersion === 'number' && Number.isInteger(data.courseVersion) && data.courseVersion >= 1 ? { courseVersion: data.courseVersion } : {}) };
  }
  private quizSummaries(value: unknown): { [lessonId: string]: QuizAttemptSummary } {
    const summaries: { [lessonId: string]: QuizAttemptSummary } = {};
    Object.entries(this.object(value) ?? {}).forEach(([lessonId, entry]) => {
      const summary = this.object(entry);
      if (summary) summaries[lessonId] = { attempts: this.integer(summary.attempts), bestPercent: this.finiteOrNull(summary.bestPercent), latestPercent: this.finiteOrNull(summary.latestPercent) };
    });
    return summaries;
  }
  private lesson(id: string, data: Data): CourseLesson | null {
    const allowed = ['video', 'text', 'quiz', 'assignment', 'resource', 'document'] as const;
    // File lessons (document/pdf/image/audio/file, e.g. from the app's course creator) open their file like a resource.
    const storedType: unknown = FILE_LESSON_TYPES.includes(this.text(data.type)) ? 'document' : data.type;
    const type = allowed.find((candidate) => candidate === storedType);
    if (!type || !this.text(data.courseId) || !this.text(data.moduleId) || !this.text(data.title)) return null;
    // Same sources as the website lesson page: the media is contentUrl, attachedFile or a URL in content; content is HTML text.
    const content = this.text(data.content);
    const contentIsUrl = /^https?:\/\//i.test(content);
    const mediaUrl = this.optionalText(data.contentUrl) ?? this.optionalText(data.attachedFile) ?? (contentIsUrl ? content : undefined);
    return { id, courseId: this.text(data.courseId), moduleId: this.text(data.moduleId), title: this.text(data.title), description: this.optionalText(data.description),
      type, content: contentIsUrl ? undefined : this.plainText(content),
      // Formatted text keeps its HTML for RichBlogContent, which rebuilds it from a closed set of native blocks.
      ...(!contentIsUrl && /<[a-z][^>]*>/i.test(content) ? { contentHtml: content.slice(0, 200000) } : {}),
      transcript: this.optionalText(data.transcript),
      captionsUrl: this.optionalText(data.captionsUrl),
      mediaUrl, quizQuestions: this.quizQuestions(data.quizQuestions),
      ...(data.submissionWindow !== undefined ? { submissionWindow: readQuizSubmissionWindow(data.submissionWindow) } : {}),
      ...(typeof data.maxAttempts === 'number' && Number.isInteger(data.maxAttempts) && data.maxAttempts > 0 ? { maxAttempts: data.maxAttempts } : {}),
      duration: this.integer(data.duration), order: this.integer(data.order),
      isRequired: data.isRequired === true, isPublished: data.isPublished !== false, isFree: data.isFree === true || data.isPreview === true,
      ...(this.timestamp(data.availableFrom) ? { availableFrom: this.timestamp(data.availableFrom) } : {}),
      ...(data.bodyGated === true ? { bodyGated: true } : {}),
      dueDate: this.timestamp(data.dueDate), submissionsOpenAt: this.timestamp(data.submissionsOpenAt), points: typeof data.points === 'number' && Number.isFinite(data.points) ? Math.max(0, data.points) : undefined,
      allowLateSubmission: data.allowLateSubmission === true, attachments: this.files(data.attachments, true), ...this.assignmentPolicies(data) };
  }
  /** An assignment's rubric, late penalty and resubmission policy (left out when the lesson has none). */
  private assignmentPolicies(data: Data): Pick<CourseLesson, 'rubric' | 'latePenalty' | 'resubmission'> {
    if (data.type !== 'assignment') return {};
    const rubric = decodeRubric(data.rubric);
    return { ...(rubric ? { rubric } : {}), latePenalty: decodeLatePenalty(data.latePenalty), resubmission: decodeResubmission(data.resubmission) };
  }
  /**
   * Every stored question, in server order: the server marks answers[index] against quizQuestions[index], so dropping
   * one (e.g. a short-answer question with no options) would shift every later answer. The answer key (correctIndex,
   * explanation) is never decoded, even from lessons written before it moved server-side.
   */
  private quizQuestions(value: unknown): CourseQuizQuestion[] {
    if (!Array.isArray(value)) return [];
    return value.map((item: unknown, index): CourseQuizQuestion => {
      const question: Data = this.object(item) ?? {};
      const storedOptions = this.textList(question.options);
      const type = this.questionType(question.type, storedOptions.length);
      const options = type === 'short_answer' ? [] : type === 'true_false' && storedOptions.length < 2 ? ['True', 'False'] : storedOptions;
      return { id: this.text(question.id) || 'question-' + index, title: this.text(question.title) || this.text(question.question) || 'Question ' + (index + 1), options, type,
        points: typeof question.points === 'number' && Number.isFinite(question.points) ? Math.max(0, question.points) : 1 };
    });
  }
  private questionType(value: unknown, optionCount: number): CourseQuizQuestionType {
    if (value === 'tf' || value === 'true_false') return 'true_false';
    if (value === 'short' || value === 'short_answer') return 'short_answer';
    return optionCount > 0 ? 'multiple_choice' : 'short_answer';
  }
  private resource(id: string, data: Data): CourseResource | null {
    // A resource whose link is held until its lesson opens (resourceReleaseHold) has no url: it is listed as "Opens <time>".
    const held = data.releaseHeld === true;
    if (!this.text(data.moduleId) || (!held && !/^https?:\/\//i.test(this.text(data.url)))) return null;
    const type = data.type === 'link' || data.type === 'video' || data.type === 'document' ? data.type : 'file';
    const heldUntil = held ? this.timestamp(data.heldUntil) : undefined;
    return { id, moduleId: this.text(data.moduleId), title: this.text(data.title) || 'Resource', type, url: held ? '' : this.text(data.url),
      size: this.integer(data.size) || undefined, format: this.optionalText(data.format), description: this.optionalText(data.description),
      order: this.integer(data.order), isRequired: data.isRequired === true, ...(held ? { releaseHeld: true, ...(heldUntil ? { heldUntil } : {}) } : {}) };
  }
  private plainText(html: string): string | undefined {
    const text = html
      .replace(/<\s*(br|\/p|\/div|\/li|\/h[1-6])\s*\/?>/gi, '\n')
      .replace(/<li[^>]*>/gi, '• ')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return text || undefined;
  }
  private announcement(id: string, data: Data): CourseAnnouncement | null {
    if (!this.text(data.courseId) || !this.text(data.title) || !this.text(data.body ?? data.content)) return null;
    return { id, courseId: this.text(data.courseId), title: this.text(data.title), body: this.text(data.body ?? data.content),
      authorName: this.text(data.authorName) || 'Instructor', authorAvatar: this.optionalText(data.authorAvatar), important: data.important === true, createdAt: this.timestamp(data.createdAt) };
  }
  private instructor(id: string, data: Data): InstructorProfile | null {
    if (!this.text(data.name) || data.isVerified !== true) return null;
    return { id, name: this.text(data.name), avatar: this.optionalText(data.avatar), bio: this.optionalText(data.bio), specialties: this.textList(data.specialties),
      rating: this.number(data.rating), totalStudents: this.integer(data.totalStudents), totalCourses: this.integer(data.totalCourses), isVerified: true };
  }
  private category(id: string, data: Data): CourseCategory | null {
    if (!this.text(data.name)) return null;
    return { id, name: this.text(data.name), description: this.optionalText(data.description), icon: this.optionalText(data.icon), color: this.optionalText(data.color),
      order: this.integer(data.order), isActive: data.isActive === true, courseCount: this.integer(data.courseCount) };
  }
  private cxc(id: string, data: Data): CxcSubject | null {
    const level = data.level === 'CSEC' || data.level === 'CAPE' ? data.level : null;
    if (!level || !this.text(data.title) || !this.text(data.code)) return null;
    return { id, code: this.text(data.code), title: this.text(data.title), level, category: this.text(data.category),
      topicsCount: this.integer(data.topicsCount), pastPapersCount: this.integer(data.pastPapersCount), papers: [] };
  }
  private requireUserId(): string { const userId = auth.currentUser?.uid; if (!userId) throw new Error('You must be signed in to use E-Learning.'); return userId; }
  private assertWebSession(userId: string): void {
    if (!userId || auth.currentUser?.uid !== userId) throw new Error('Your account changed. Reopen E-Learning.');
  }
  private object(value: unknown): Data | null { return value && typeof value === 'object' && !Array.isArray(value) ? value as Data : null; }
  private text(value: unknown): string { return typeof value === 'string' ? value.trim() : ''; }
  private optionalText(value: unknown): string | undefined { const result = this.text(value); return result || undefined; }
  private number(value: unknown): number { return typeof value === 'number' && Number.isFinite(value) ? value : 0; }
  private finiteOrNull(value: unknown): number | null { return typeof value === 'number' && Number.isFinite(value) ? value : null; }
  private integer(value: unknown): number { return Math.max(0, Math.round(this.number(value))); }
  private textList(value: unknown): string[] { return Array.isArray(value) ? value.map((entry) => this.text(entry)).filter(Boolean) : []; }
  private timestamp(value: unknown): string | undefined {
    if (typeof value === 'string' && Number.isFinite(Date.parse(value))) return new Date(value).toISOString();
    if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
    const candidate = this.object(value);
    if (candidate && typeof candidate.toDate === 'function') {
      const converted: unknown = candidate.toDate();
      if (converted instanceof Date && Number.isFinite(converted.getTime())) return converted.toISOString();
    }
    return undefined;
  }
}
export const courseService = CourseService.getInstance();
