import { OURLIME_SITE_URL } from '@/lib/constants/site';
import type {
  Certificate,
  CertificateEvent,
  CertificateEligibility,
  CertificateMissingReason,
  CertificateNameDisplay,
  CourseCertificate,
  CourseSuggestion,
  CourseVersionHistory,
  CourseVersionSummary,
  LearnerCourseState,
  LearningPath,
  LearningPathLevel,
  ManagedLearningPath,
  PrerequisiteLink,
  PrerequisiteStatus,
  ProfileCertificate,
  PublicCertificate,
} from '@/lib/types/course';

/*
 * Pure decoders and wording for learning depth (E-Learning slice 4), shared by the catalog, course screen, My learning,
 * the certificate screen and the profile. The server decides prerequisites, eligibility and every certificate fact;
 * these only read what it stored or returned, leniently, and say it in plain words. No Firebase here (unit-tested).
 */

type Source = { [field: string]: unknown };

export const CERTIFICATE_LABEL = 'Ourlime course completion — not an accredited qualification';
export const NAME_DISPLAY_OPTIONS: { value: CertificateNameDisplay; label: string }[] = [
  { value: 'name', label: 'My name' },
  { value: 'short', label: 'First name and initial' },
  { value: 'hidden', label: 'Hide my name' },
];
export const VERIFICATION_CODE_PATTERN = /^OLC-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const object = (value: unknown): Source | null => (value && typeof value === 'object' && !Array.isArray(value) ? value as Source : null);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const number = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

/** A Firestore Timestamp, a Date or an ISO string as an ISO string. */
export function readIsoDate(value: unknown): string | null {
  if (value && typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: unknown }).toDate === 'function') {
    const date: unknown = (value as { toDate: () => unknown }).toDate();
    return date instanceof Date && !Number.isNaN(date.getTime()) ? date.toISOString() : null;
  }
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  return typeof value === 'string' && value && Number.isFinite(Date.parse(value)) ? value : null;
}

export function readPrerequisiteLinks(value: unknown): PrerequisiteLink[] {
  return list(value).flatMap((entry) => {
    const link = object(entry);
    return link && text(link.courseId) ? [{ courseId: text(link.courseId), title: text(link.title) || 'Course', required: link.required === true }] : [];
  }).slice(0, 10);
}

export function decodePrerequisiteStatus(value: unknown, courseId: string): PrerequisiteStatus {
  const source = object(value) ?? {};
  return {
    courseId,
    links: list(source.links).flatMap((entry) => {
      const link = object(entry);
      return link && text(link.courseId) ? [{ courseId: text(link.courseId), title: text(link.title) || 'Course', required: link.required === true, completed: link.completed === true }] : [];
    }),
    missingRequired: readPrerequisiteLinks(source.missingRequired),
    missingRecommended: readPrerequisiteLinks(source.missingRecommended),
  };
}

/** "Complete "Basics" and "Tools" before you enroll in this course." (the same words the server refuses with). */
export function prerequisiteBlockMessage(missing: readonly PrerequisiteLink[]): string {
  if (missing.length === 0) return '';
  const titles = missing.map((link) => `"${link.title}"`);
  const joined = titles.length === 1 ? titles[0] : `${titles.slice(0, -1).join(', ')} and ${titles[titles.length - 1]}`;
  return `Complete ${joined} before you enroll in this course.`;
}

const STATES: readonly LearnerCourseState[] = ['completed', 'in_progress', 'not_started', 'unavailable'];

export function decodeLearningPath(value: unknown): LearningPath | null {
  const source = object(value);
  if (!source || !text(source.id)) return null;
  const progress = object(source.progress);
  return {
    id: text(source.id), title: text(source.title) || 'Learning path', description: text(source.description), level: text(source.level) || 'mixed',
    ownerName: text(source.ownerName) || 'Instructor',
    courses: list(source.courses).flatMap((entry) => {
      const course = object(entry);
      return course && text(course.courseId) ? [{ courseId: text(course.courseId), title: text(course.title) || 'Course', image: text(course.image), available: course.available === true }] : [];
    }),
    progress: progress ? {
      steps: list(progress.steps).flatMap((entry) => {
        const step = object(entry);
        const state = STATES.find((candidate) => candidate === step?.state);
        return step && text(step.courseId) && state ? [{ courseId: text(step.courseId), title: text(step.title) || 'Course', state, progress: Math.max(0, Math.min(100, number(step.progress))) }] : [];
      }),
      completedCount: number(progress.completedCount), availableCount: number(progress.availableCount), percent: Math.max(0, Math.min(100, number(progress.percent))),
      nextCourseId: text(progress.nextCourseId) || null, nextReason: text(progress.nextReason),
    } : null,
  };
}

export const PATH_LEVELS: { value: LearningPathLevel; label: string }[] = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
  { value: 'mixed', label: 'Mixed levels' },
];
/** The server's path limits (functions LearningPathRules). */
export const PATH_MIN_COURSES = 2;
export const PATH_MAX_COURSES = 12;
export const PATH_TITLE_MAX = 200;
export const PATH_DESCRIPTION_MAX = 3000;

export function pathLevelLabel(level: string): string {
  return PATH_LEVELS.find((entry) => entry.value === level)?.label ?? 'Mixed levels';
}

/** An author's own path (learning_paths with mine: true, save_learning_path, archive_learning_path). */
export function decodeManagedLearningPath(value: unknown): ManagedLearningPath | null {
  const path = decodeLearningPath(value);
  const source = object(value);
  if (!path || !source) return null;
  return { id: path.id, title: path.title, description: path.description, level: path.level, ownerName: path.ownerName, courses: path.courses, ownerId: text(source.ownerId), status: source.status === 'archived' ? 'archived' : 'published', updatedAt: text(source.updatedAt) || null };
}

export function decodeSuggestion(value: unknown): CourseSuggestion | null {
  const source = object(value);
  if (!source || !text(source.courseId)) return null;
  const reasons = list(source.reasons).map((entry) => text(object(entry)?.text)).filter(Boolean);
  // A suggestion is never shown without the reason behind it.
  if (reasons.length === 0) return null;
  return { courseId: text(source.courseId), title: text(source.title) || 'Course', image: text(source.image), category: text(source.category), instructorName: text(source.instructorName), reasons };
}

const certificateStatus = (value: unknown): 'valid' | 'revoked' => (value === 'revoked' ? 'revoked' : 'valid');

export function decodePublicCertificate(code: string, value: unknown): PublicCertificate {
  const source = object(value) ?? {};
  return {
    code, courseId: text(source.courseId), courseTitle: text(source.courseTitle) || 'Course',
    courseVersion: number(source.courseVersion) >= 1 ? number(source.courseVersion) : 1, instructorName: text(source.instructorName), criteria: text(source.criteria),
    completedAt: readIsoDate(source.completedAt), issuedAt: readIsoDate(source.issuedAt), status: certificateStatus(source.status),
    statusChangedAt: readIsoDate(source.statusChangedAt), correctedAt: readIsoDate(source.correctedAt), learnerName: text(source.learnerName),
  };
}

/** The learner's own certificate, from certificates/{id} or the server's certificate view (code or verificationCode). */
export function decodeCertificate(id: string, value: unknown): Certificate | null {
  const source = object(value);
  const code = text(source?.code) || text(source?.verificationCode);
  if (!source || !VERIFICATION_CODE_PATTERN.test(code)) return null;
  const isMinor = source.isMinor === true;
  const display = NAME_DISPLAY_OPTIONS.find((option) => option.value === source.nameDisplay)?.value ?? 'name';
  return {
    ...decodePublicCertificate(code, source), id: text(source.id) || id, statusReason: text(source.statusReason),
    nameDisplay: isMinor && display === 'name' ? 'short' : display, showOnProfile: source.showOnProfile === true, isMinor,
    // The server view says underReview; the stored record has the staff flag. Older records have neither (false).
    underReview: source.underReview === true || (source.reviewStatus === 'pending' && typeof source.reviewOpenCount === 'number' && source.reviewOpenCount > 0),
  };
}

/** One of a course's issued certificates, for its instructor: the learner's certificate with the holder's display-safe name. */
export function decodeCourseCertificate(value: unknown): CourseCertificate | null {
  const certificate = decodeCertificate('', value);
  return certificate?.id ? { ...certificate, holderName: text(object(value)?.holderName) || 'Learner' } : null;
}

const CERTIFICATE_EVENTS: readonly CertificateEvent['event'][] = ['issued', 'revoked', 'reinstated', 'corrected'];

export function decodeCertificateEvent(value: unknown): CertificateEvent | null {
  const source = object(value);
  const event = CERTIFICATE_EVENTS.find((candidate) => candidate === source?.event);
  if (!source || !event) return null;
  return {
    id: text(source.id), event, reason: text(source.reason), actorRole: text(source.actorRole) || 'system', createdAt: readIsoDate(source.createdAt),
    changes: list(source.changes).flatMap((entry) => {
      const change = object(entry);
      return change ? [{ field: text(change.field), from: text(change.from), to: text(change.to) }] : [];
    }),
  };
}

const CHANGE_FIELD_LABELS: { [field: string]: string } = { courseTitle: 'course title', instructorName: 'instructor name' };

/** "Corrected on 3 December 2026 by instructor: Wrong name (instructor name: "A" to "B")". */
export function certificateEventText(event: CertificateEvent): string {
  const date = formatCertificateDate(event.createdAt);
  const changes = event.changes.filter((change) => change.field !== 'status').map((change) => ` (${CHANGE_FIELD_LABELS[change.field] ?? change.field}: "${change.from}" to "${change.to}")`).join('');
  return `${event.event.charAt(0).toUpperCase()}${event.event.slice(1)}${date ? ` on ${date}` : ''} by ${event.actorRole}${event.reason ? `: ${event.reason}` : ''}${changes}`;
}

/** A pasted course link or a bare course ID; '' when it is neither (web lib/eLearning/courseReference.ts). */
export function readCourseReference(value: string): string {
  const trimmed = value.trim();
  const id = /\/courses\/([A-Za-z0-9_-]+)/.exec(trimmed)?.[1] ?? trimmed;
  return /^[A-Za-z0-9_-]{1,150}$/.test(id) ? id : '';
}

/** What a typed or pasted certificate code means: spaces removed, capitals, and a pasted certificate link reduced to its code. */
export function normalizeCertificateCode(value: string): string {
  const compact = value.replace(/\s+/g, '').toUpperCase();
  return /OLC-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}/.exec(compact)?.[0] ?? compact;
}

export function decodeEligibility(value: unknown): CertificateEligibility {
  const source = object(value) ?? {};
  const reasons: readonly CertificateMissingReason[] = ['not_completed', 'quiz_not_attempted', 'assignment_not_submitted', 'capstone_not_verified'];
  return {
    eligible: source.eligible === true, requiredCount: number(source.requiredCount), completedCount: number(source.completedCount),
    missing: list(source.missing).flatMap((entry) => {
      const item = object(entry);
      const reason = reasons.find((candidate) => candidate === item?.reason);
      return item && text(item.lessonId) && reason ? [{ lessonId: text(item.lessonId), title: text(item.title) || 'Lesson', reason }] : [];
    }),
  };
}

export function decodeProfileCertificate(code: string, value: unknown): ProfileCertificate {
  const source = object(value) ?? {};
  return { code, courseTitle: text(source.courseTitle) || 'Course', instructorName: text(source.instructorName), completedAt: readIsoDate(source.completedAt) };
}

export function missingReasonLabel(reason: CertificateMissingReason): string {
  if (reason === 'capstone_not_verified') return 'Have your capstone project verified by the instructor';
  if (reason === 'quiz_not_attempted') return 'Submit an attempt';
  if (reason === 'assignment_not_submitted') return 'Hand it in';
  return 'Complete this lesson';
}

export function learnerCourseStateLabel(state: LearnerCourseState): string {
  if (state === 'completed') return 'Completed';
  if (state === 'in_progress') return 'In progress';
  if (state === 'unavailable') return 'No longer available';
  return 'Not started';
}

/** The public check on the website, which anyone with the link can open (and print or save as a PDF). */
export function certificateWebLink(code: string): string {
  return `${OURLIME_SITE_URL}/eLearning/certificates/${encodeURIComponent(code)}`;
}

export function formatCertificateDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
}

// ── Published course versions and timed release ──

export const CHANGE_NOTE_MAX = 500;

const versionNumber = (value: unknown): number => (typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : 1);
const isoOrNull = (value: unknown): string | null => (typeof value === 'string' && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null);

/** The course_versions response. Unknown reasons read as 'published'; staff get no enrolled version. */
export function decodeVersionHistory(data: Source): CourseVersionHistory {
  const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
  const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0);
  const versions: CourseVersionSummary[] = Array.isArray(data.versions)
    ? data.versions.flatMap((entry: unknown) => {
      if (!entry || typeof entry !== 'object') return [];
      const item = entry as Source;
      const reason = item.reason === 'correction' || item.reason === 'republished' ? item.reason : 'published';
      return [{ version: versionNumber(item.version), reason, changeNote: text(item.changeNote), publishedAt: isoOrNull(item.publishedAt), lessonCount: count(item.lessonCount), requiredLessonCount: count(item.requiredLessonCount) }];
    })
    : [];
  return {
    courseId: text(data.courseId), currentVersion: versionNumber(data.currentVersion), versionPublishedAt: isoOrNull(data.versionPublishedAt),
    versionChangeNote: text(data.versionChangeNote), enrolledVersion: typeof data.enrolledVersion === 'number' ? versionNumber(data.enrolledVersion) : null,
    hasEarlierHistory: data.hasEarlierHistory === true, versions,
  };
}

export function versionReasonLabel(reason: CourseVersionSummary['reason']): string {
  if (reason === 'correction') return 'Correction';
  if (reason === 'republished') return 'Published again';
  return 'First published';
}

/** "Updated 3 Dec 2026: <note>", or '' when the current version has no correction note. */
export function versionUpdateText(history: Pick<CourseVersionHistory, 'versionChangeNote' | 'versionPublishedAt'>, locale?: string): string {
  if (!history.versionChangeNote) return '';
  const date = history.versionPublishedAt ? ` ${new Date(history.versionPublishedAt).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })}` : '';
  return `Updated${date}: ${history.versionChangeNote}`;
}

/** Timed release (the server's CourseReleaseRules): the later of the lesson's and its module's ISO time, or null (open). */
export function lessonOpensAt(lesson: { availableFrom?: string }, courseModule?: { availableFrom?: string }): Date | null {
  const times = [lesson.availableFrom, courseModule?.availableFrom].map((value) => (value ? Date.parse(value) : Number.NaN)).filter((time) => Number.isFinite(time));
  return times.length ? new Date(Math.max(...times)) : null;
}

export function isLessonReleased(lesson: { availableFrom?: string }, courseModule: { availableFrom?: string } | undefined, nowMs: number): boolean {
  const opensAt = lessonOpensAt(lesson, courseModule);
  return opensAt === null || nowMs >= opensAt.getTime();
}

export function formatOpensAt(opensAt: Date, locale?: string): string {
  return `Opens ${opensAt.toLocaleString(locale, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}`;
}

/** A short countdown ("in 2 days 3 h", "in 4 h 10 min", "in 5 min"), or '' once open. */
export function opensInText(opensAt: Date, nowMs: number): string {
  const remaining = opensAt.getTime() - nowMs;
  if (remaining <= 0) return '';
  const minutes = Math.ceil(remaining / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  if (days > 0) return `in ${days} ${days === 1 ? 'day' : 'days'}${hours ? ` ${hours} h` : ''}`;
  if (hours > 0) return `in ${hours} h${rest ? ` ${rest} min` : ''}`;
  return `in ${rest} min`;
}
