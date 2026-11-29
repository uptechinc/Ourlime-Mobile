export const COURSE_DRAFT_FILE_TYPES = ['video', 'pdf', 'document', 'image'] as const;
export const COURSE_DRAFT_LESSON_TYPES = ['video', 'text', 'quiz', 'assignment', 'resource'] as const;
export const COURSE_DRAFT_LEVELS = ['beginner', 'intermediate', 'advanced'] as const;

export type CourseDraftFile = { id: string; path: string; name: string; type: typeof COURSE_DRAFT_FILE_TYPES[number]; size: number };
export type CourseDraftLesson = {
  id: string;
  title: string;
  description: string;
  type: typeof COURSE_DRAFT_LESSON_TYPES[number];
  duration: number;
  isRequired: boolean;
  isPreview?: true;
  content: string;
  transcript: string;
  attachedFile: string | null;
  /**
   * Timed release: when the lesson opens for learners (ISO 8601). It opens at the later of this and its module's time.
   * Clients send null to clear it; a save that leaves the field out (an app build from before release times) keeps
   * the saved time. The server stores only set times.
   */
  availableFrom?: string | null;
};
export type CourseDraftModule = {
  id: string;
  title: string;
  description: string;
  /** When every lesson in the module opens at the earliest (ISO 8601); same null and missing rules as lessons. */
  availableFrom?: string | null;
  lessons: CourseDraftLesson[];
};
export type CourseDraftContent = {
  course: {
    title: string;
    shortDescription: string;
    description: string;
    category: string;
    subcategory: string;
    level: typeof COURSE_DRAFT_LEVELS[number];
    price: number;
    tags: string[];
    learningObjectives: string[];
    prerequisites: string[];
  };
  modules: CourseDraftModule[];
  files: CourseDraftFile[];
  thumbnail: CourseDraftFile | null;
};
export type CourseDraftState = { revision: number; draft: CourseDraftContent | null };
export type CourseDraftInput =
  | { action: 'course_draft_get'; editorId: string }
  | { action: 'course_draft_save'; editorId: string; expectedRevision: number; draft: CourseDraftContent }
  | { action: 'course_draft_discard'; editorId: string; expectedRevision: number };

/** Explicit saves and navigation are infrequent, so compare the serialized data only on leave. A cleared release time
 * (null) is the same as none, because the server stores only set times. */
export function sameDraftContent(left: CourseDraftContent, right?: CourseDraftContent | null): boolean {
  const canonical = (value: CourseDraftContent): string => JSON.stringify(value, (_key: string, field: unknown) => {
    if (!field || typeof field !== 'object' || Array.isArray(field)) return field;
    return Object.fromEntries(Object.entries(field)
      .filter(([name, entry]) => !(name === 'availableFrom' && entry === null))
      .sort(([first], [second]) => first.localeCompare(second)));
  });
  return Boolean(right && canonical(left) === canonical(right));
}

/*
 * Timed release rules shared by the course draft service, the web wizard and the app wizard. The bounds and messages
 * match publish_course and set_content_release (functions/src/CourseReleaseRules.ts readReleaseInput).
 * - A time in the past (up to a year back) is allowed and means "open now".
 * - A lesson opens at the later of its own and its module's time, so a lesson time earlier than its module's has no
 *   effect; the wizards show the effective time.
 * - An assignment due, or a quiz closing, at or before its effective opening is an error wherever both times are known
 *   (the wizards have no due dates; create_assessment and set_content_release are where they meet).
 */

/** How far ahead a release can be scheduled (about five years). */
export const COURSE_RELEASE_MAX_AHEAD_MS = 5 * 366 * 24 * 60 * 60 * 1000;
/** How far back a release time may be (older times are treated as typing mistakes). */
export const COURSE_RELEASE_MAX_BEHIND_MS = 366 * 24 * 60 * 60 * 1000;

/** Why a release time cannot be saved or published, or null when it can (null and missing mean "no time"). */
export function courseReleaseProblem(value: string | null | undefined, now: number): string | null {
  if (value === null || value === undefined) return null;
  const parsed = value.length > 64 ? Number.NaN : Date.parse(value);
  if (!Number.isFinite(parsed)) return 'Choose when this content opens, or clear the time.';
  if (parsed > now + COURSE_RELEASE_MAX_AHEAD_MS) return 'Choose an opening time within the next five years.';
  if (parsed < now - COURSE_RELEASE_MAX_BEHIND_MS) return 'Choose a recent or future opening time, or clear it.';
  return null;
}

/** A release time in milliseconds, or null when there is none or it cannot be read. */
export function courseReleaseMs(value: string | null | undefined): number | null {
  if (typeof value !== 'string') return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

type Releasable = { availableFrom?: string | null };

/** When a lesson opens: the later of its own and its module's time (ms), or null when it opens straight away. */
export function draftLessonOpensAt(module: Releasable, lesson: Releasable): number | null {
  const times = [courseReleaseMs(lesson.availableFrom), courseReleaseMs(module.availableFrom)].filter((time): time is number => time !== null);
  return times.length ? Math.max(...times) : null;
}

/** An assignment due date or quiz closing time that falls at or before the lesson's opening, or null when it is fine. */
export function releaseDeadlineProblem(kind: 'assignment' | 'quiz', opensAt: number | null, deadline: number | null): string | null {
  if (opensAt === null || deadline === null || deadline > opensAt) return null;
  return kind === 'assignment'
    ? 'This assignment is due before it opens, so every hand-in would be late. Choose a later due date or an earlier opening time.'
    : 'This quiz closes before it opens, so no learner could take it. Choose a later closing time or an earlier opening time.';
}

export type CourseDraftReleaseIssue = { kind: 'module' | 'lesson'; id: string; message: string };

/** Every release time in the draft that the server would refuse. */
export function draftReleaseIssues(modules: readonly (Releasable & { id: string; lessons: readonly (Releasable & { id: string })[] })[], now: number): CourseDraftReleaseIssue[] {
  return modules.flatMap((module) => {
    const own = courseReleaseProblem(module.availableFrom, now);
    return [
      ...(own ? [{ kind: 'module' as const, id: module.id, message: own }] : []),
      ...module.lessons.flatMap((lesson) => {
        const problem = courseReleaseProblem(lesson.availableFrom, now);
        return problem ? [{ kind: 'lesson' as const, id: lesson.id, message: problem }] : [];
      }),
    ];
  });
}

export type CourseDraftScheduleEntry = {
  kind: 'module' | 'lesson';
  id: string;
  title: string;
  moduleTitle: string;
  /** The effective opening (ms): for a lesson, the later of its own and its module's time. */
  opensAt: number;
  /** For a lesson: true when its module's later time decides when it opens. */
  followsModule: boolean;
};

/** Modules and lessons that are not open yet at `now`, soonest first, for the publish review. */
export function draftReleaseSchedule(
  modules: readonly (Releasable & { id: string; title: string; lessons: readonly (Releasable & { id: string; title: string })[] })[],
  now: number,
): CourseDraftScheduleEntry[] {
  const entries = modules.flatMap((module): CourseDraftScheduleEntry[] => {
    const moduleOpens = courseReleaseMs(module.availableFrom);
    const lessons = module.lessons.flatMap((lesson): CourseDraftScheduleEntry[] => {
      const own = courseReleaseMs(lesson.availableFrom);
      const opensAt = draftLessonOpensAt(module, lesson);
      // Lessons that only follow their module are covered by the module's row.
      if (own === null || opensAt === null || opensAt <= now) return [];
      return [{ kind: 'lesson', id: lesson.id, title: lesson.title, moduleTitle: module.title, opensAt, followsModule: moduleOpens !== null && moduleOpens > own }];
    });
    return moduleOpens !== null && moduleOpens > now
      ? [{ kind: 'module', id: module.id, title: module.title, moduleTitle: module.title, opensAt: moduleOpens, followsModule: false }, ...lessons]
      : lessons;
  });
  return entries.sort((left, right) => left.opensAt - right.opensAt);
}
