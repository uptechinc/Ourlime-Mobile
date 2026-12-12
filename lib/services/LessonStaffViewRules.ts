/*
 * Who is reading a course's lessons, for timed lessons before their opening and resources held until then (display only:
 * the server's lesson_body and media_link actions decide; same rules as the website's lib/eLearning/lessonStaffView).
 * Staff are the course's instructor, the administrators (users isAdmin, or role / accountType 'admin', as the server's
 * accessPolicy) and the assistants of any of its classes (courseStaff/{courseId}_{uid}). Staff read a held-back lesson
 * read only with a banner. A staff preview session (ID token with previewPage) may call only manageLearning
 * lesson_body_preview (read only, course staff only), so the lesson screen loads held-back bodies through it there.
 */

import { canLearning, isLearningAdministratorRecord } from '@/lib/utils/learningPermissions';

export type LessonViewerRole = 'owner' | 'admin' | 'assistant' | 'learner';
export type LessonStaffSignals = {
  userId: string | null | undefined;
  instructorId: string | null | undefined;
  admin: boolean;
  assistantCohortIds: readonly string[];
  staffPreview: boolean;
};
export type LessonStaffView = { role: LessonViewerRole; staff: boolean; staffPreview: boolean };
export type EarlyLessonMode = 'open' | 'staff_early' | 'preview_blocked' | 'locked';

type Source = { [field: string]: unknown };

export const LEARNER_VIEW: LessonStaffView = { role: 'learner', staff: false, staffPreview: false };

export function lessonStaffView(signals: LessonStaffSignals): LessonStaffView {
  const userId = signals.userId ?? '';
  if (!userId) return { ...LEARNER_VIEW, staffPreview: signals.staffPreview };
  // Who may see held-back lessons is the shared learning permission course.view_staff; the role only names how.
  const staff = canLearning('course.view_staff', { uid: userId, platformAdmin: signals.admin, verifiedInstructor: false }, { courseOwnerId: signals.instructorId ?? '', assistantCohortIds: signals.assistantCohortIds });
  const role: LessonViewerRole = !staff ? 'learner'
    : signals.instructorId === userId ? 'owner'
      : signals.admin ? 'admin'
        : 'assistant';
  return { role, staff, staffPreview: signals.staffPreview };
}

export function earlyLessonMode(view: LessonStaffView, released: boolean): EarlyLessonMode {
  if (released) return 'open';
  if (!view.staff) return 'locked';
  return view.staffPreview ? 'preview_blocked' : 'staff_early';
}

/** lesson_body, or the read-only lesson_body_preview (course staff; the one read a staff preview session may make). */
export type LessonBodyAction = 'lesson_body' | 'lesson_body_preview';

/**
 * Which server read loads a held-back body on the lesson screen: lesson_body (it also moves a released body back) for
 * open lessons and staff outside preview, the read-only lesson_body_preview for staff in a staff preview session; null:
 * none (a learner before the opening, or a non-staff preview session). Same rule as the website's heldBodyAction.
 */
export function heldBodyAction(view: LessonStaffView, released: boolean): LessonBodyAction | null {
  if (view.staffPreview) return view.staff ? 'lesson_body_preview' : null;
  return released || view.staff ? 'lesson_body' : null;
}

export function isAdministratorRecord(profile: Source | undefined): boolean {
  return isLearningAdministratorRecord(profile);
}

export function readAssistantCohortIds(record: Source | undefined, userId: string): string[] {
  if (!record || record.userId !== userId || !Array.isArray(record.cohortIds)) return [];
  return [...new Set(record.cohortIds.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0))];
}

export function isStaffPreviewClaims(claims: Source | null | undefined): boolean {
  return typeof claims?.previewPage === 'string' && claims.previewPage !== '';
}

const formatTime = (date: Date, locale?: string): string =>
  date.toLocaleString(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function staffEarlyBanner(opensAt: Date, locale?: string): string {
  return `Not open to learners until ${formatTime(opensAt, locale)}. You are seeing it as course staff; it is read only here.`;
}

/**
 * Which server action signs a course file link: media_link, or the read-only media_link_preview for course staff in a
 * staff preview session (media_link is refused there; the server refuses everyone else). Same rule as the website.
 */
export function mediaLinkAction(view: LessonStaffView): 'media_link' | 'media_link_preview' {
  return view.staffPreview && view.staff ? 'media_link_preview' : 'media_link';
}

/** The message when a file cannot be opened: in staff preview it says why that can happen. */
export function fileOpenErrorMessage(view: LessonStaffView): string {
  return view.staffPreview
    ? 'This file could not be opened. In staff preview, files open only for the course staff while the preview is active. Start the preview again if it has ended.'
    : 'This file could not be opened on this device.';
}

/** The banner on a lesson read in a staff preview session before its opening. */
export function staffPreviewEarlyBanner(opensAt: Date, locale?: string): string {
  return `${staffEarlyBanner(opensAt, locale)} Staff preview: nothing you do here is saved.`;
}

export const STAFF_PREVIEW_HELD_MESSAGE ='Lessons that have not opened yet cannot be shown in staff preview. Sign in normally as course staff to read this lesson before it opens.';

// ── Resources held until their lesson opens (server flag resourceReleaseHold) ──

/** `link` as before; `held` for a learner before the opening (no link); `server` opens through media_link. */
export function heldResourceDisplay(resource: { releaseHeld?: boolean; heldUntil?: string }, staff: boolean, nowMs: number): 'link' | 'held' | 'server' {
  if (resource.releaseHeld !== true) return 'link';
  if (staff) return 'server';
  const opensAt = resource.heldUntil ? Date.parse(resource.heldUntil) : Number.NaN;
  return Number.isFinite(opensAt) && nowMs >= opensAt ? 'server' : 'held';
}

export function heldResourceLabel(resource: { heldUntil?: string }, locale?: string): string {
  const opensAt = resource.heldUntil ? Date.parse(resource.heldUntil) : Number.NaN;
  return Number.isFinite(opensAt) ? `Opens ${formatTime(new Date(opensAt), locale)}` : 'Opens with its lesson';
}
