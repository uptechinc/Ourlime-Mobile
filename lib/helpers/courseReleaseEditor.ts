import { courseReleaseMs, draftReleaseIssues, draftReleaseSchedule, type CourseDraftScheduleEntry } from '@/lib/types/courseDraft';
import type { CourseEditorModule } from '@/lib/helpers/courseDraftEditor';

/*
 * Timed release in the app's Create course wizard. The rules (bounds, messages, "later of the lesson's and the
 * module's time") are shared with the server and the website in lib/types/courseDraft.ts, so the app refuses exactly
 * what course_draft_save and publish_course refuse. A past time is allowed: the content opens once the course is
 * published.
 */

const outline = (modules: readonly CourseEditorModule[]) => modules.map((module) => ({
  id: module.key, title: module.title, availableFrom: module.availableFrom ?? null,
  lessons: module.lessons.map((lesson) => ({ id: lesson.key, title: lesson.title, availableFrom: lesson.availableFrom ?? null })),
}));

/** Release times the server would refuse, keyed by module or lesson key. */
export function releaseErrorsByKey(modules: readonly CourseEditorModule[], now: number): Map<string, string> {
  return new Map(draftReleaseIssues(outline(modules), now).map((issue) => [issue.id, issue.message]));
}

/** Modules and lessons that will not be open when the course is published, soonest first. */
export function releaseSchedule(modules: readonly CourseEditorModule[], now: number): CourseDraftScheduleEntry[] {
  return draftReleaseSchedule(outline(modules), now);
}

export function formatReleaseTime(time: number, locale?: string): string {
  return new Date(time).toLocaleString(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** What the "Opens" field says about the effective opening (the later of the lesson's and its module's time). */
export function releaseFieldNote(target: 'module' | 'lesson', value: string | null | undefined, moduleValue: string | null | undefined, now: number, locale?: string): string {
  const own = courseReleaseMs(value);
  const parent = target === 'lesson' ? courseReleaseMs(moduleValue) : null;
  const effective = own === null ? parent : parent === null ? own : Math.max(own, parent);
  if (effective === null) return target === 'module' ? 'Opens when the course is published.' : 'Opens with its module.';
  if (effective <= now) return 'This time has passed, so it opens as soon as the course is published.';
  if (parent !== null && effective === parent && parent !== own) {
    return own === null
      ? `Opens with its module on ${formatReleaseTime(parent, locale)}.`
      : `Opens ${formatReleaseTime(parent, locale)}, with its module (the module opens later than this lesson’s own time).`;
  }
  return `Opens ${formatReleaseTime(effective, locale)}.`;
}
