/**
 * "Sort by" options and filters for the E-Learning review queues and the Pending approvals screen, matching the
 * website's Sort controls. Review queues decide whoever has waited longest first, so "Oldest first" is the default.
 */
import { compareDate, compareNumber, compareText, matchesQuery, toMillis } from './listSort';
import { isWithinDateBounds, type AdminSortOption } from './adminCommunitySort';
import type { CourseReviewItem, InstructorReviewItem } from '@/lib/types/learningReview';
import type { PendingApprovalQueue } from '@/lib/types/pendingApprovals';

type DateBounds = { startDate: Date | null; endDate: Date | null };

// ── Instructor applications ──────────────────────────────────────────────────────────────────────────────────────────

export type AdminInstructorReviewSort = 'oldest' | 'newest' | 'name_asc' | 'name_desc' | 'experience_desc';
export const DEFAULT_ADMIN_INSTRUCTOR_REVIEW_SORT: AdminInstructorReviewSort = 'oldest';
export const ADMIN_INSTRUCTOR_REVIEW_SORT_OPTIONS: AdminSortOption<AdminInstructorReviewSort>[] = [
  { value: 'oldest', label: 'Oldest first' },
  { value: 'newest', label: 'Newest first' },
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
  { value: 'experience_desc', label: 'Most experience' },
];
export const ADMIN_APPLICATION_TYPE_OPTIONS: AdminSortOption<string>[] = [
  { value: 'all', label: 'All types' },
  { value: 'individual', label: 'Individual instructor' },
  { value: 'school', label: 'School' },
  { value: 'training_company', label: 'Training company' },
];

export function sortAdminInstructorReviews(items: readonly InstructorReviewItem[], sort: AdminInstructorReviewSort): InstructorReviewItem[] {
  const compare = (a: InstructorReviewItem, b: InstructorReviewItem): number => {
    switch (sort) {
      case 'newest': return compareDate(a.submittedAt, b.submittedAt, 'descending');
      case 'name_asc': return compareText(a.name, b.name, 'ascending');
      case 'name_desc': return compareText(a.name, b.name, 'descending');
      case 'experience_desc': return compareNumber(a.yearsOfExperience, b.yearsOfExperience, 'descending');
      case 'oldest':
      default: return compareDate(a.submittedAt, b.submittedAt, 'ascending');
    }
  };
  return [...items].sort((a, b) => compare(a, b) || compareText(a.name, b.name, 'ascending'));
}

export function filterAdminInstructorReviews(items: readonly InstructorReviewItem[], filters: { query: string; applicationType: string; bounds: DateBounds }): InstructorReviewItem[] {
  return items.filter((item) =>
    matchesQuery(filters.query, item.name, item.email, item.jobTitle, item.organizationName, item.fieldsOfExpertise.join(' '), item.subjectCategories.join(' '))
    && (filters.applicationType === 'all' || item.applicationType === filters.applicationType)
    && isWithinDateBounds(toMillis(item.submittedAt), filters.bounds));
}

// ── Courses ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export type AdminCourseReviewSort = 'oldest' | 'newest' | 'title_asc' | 'title_desc' | 'instructor_asc' | 'lessons_desc' | 'price_desc' | 'price_asc';
export const DEFAULT_ADMIN_COURSE_REVIEW_SORT: AdminCourseReviewSort = 'oldest';
export const ADMIN_COURSE_REVIEW_SORT_OPTIONS: AdminSortOption<AdminCourseReviewSort>[] = [
  { value: 'oldest', label: 'Oldest first' },
  { value: 'newest', label: 'Newest first' },
  { value: 'title_asc', label: 'Title A–Z' },
  { value: 'title_desc', label: 'Title Z–A' },
  { value: 'instructor_asc', label: 'Instructor A–Z' },
  { value: 'lessons_desc', label: 'Most lessons' },
  { value: 'price_desc', label: 'Price high–low' },
  { value: 'price_asc', label: 'Price low–high' },
];
export type AdminCourseInstructorFilter = 'all' | 'verified' | 'unverified';
export type AdminCoursePriceFilter = 'all' | 'free' | 'paid';
export const ADMIN_COURSE_INSTRUCTOR_OPTIONS: AdminSortOption<AdminCourseInstructorFilter>[] = [
  { value: 'all', label: 'Any instructor' },
  { value: 'verified', label: 'Verified instructor' },
  { value: 'unverified', label: 'Not verified yet' },
];
export const ADMIN_COURSE_PRICE_OPTIONS: AdminSortOption<AdminCoursePriceFilter>[] = [
  { value: 'all', label: 'Free and paid' },
  { value: 'free', label: 'Free' },
  { value: 'paid', label: 'Paid' },
];

export function sortAdminCourseReviews(items: readonly CourseReviewItem[], sort: AdminCourseReviewSort): CourseReviewItem[] {
  const compare = (a: CourseReviewItem, b: CourseReviewItem): number => {
    switch (sort) {
      case 'newest': return compareDate(a.submittedAt, b.submittedAt, 'descending');
      case 'title_asc': return compareText(a.title, b.title, 'ascending');
      case 'title_desc': return compareText(a.title, b.title, 'descending');
      case 'instructor_asc': return compareText(a.instructorName, b.instructorName, 'ascending');
      case 'lessons_desc': return compareNumber(a.lessonCount, b.lessonCount, 'descending');
      case 'price_desc': return compareNumber(a.price, b.price, 'descending');
      case 'price_asc': return compareNumber(a.price, b.price, 'ascending');
      case 'oldest':
      default: return compareDate(a.submittedAt, b.submittedAt, 'ascending');
    }
  };
  return [...items].sort((a, b) => compare(a, b) || compareText(a.title, b.title, 'ascending'));
}

export function filterAdminCourseReviews(
  items: readonly CourseReviewItem[],
  filters: { query: string; category: string; instructor: AdminCourseInstructorFilter; price: AdminCoursePriceFilter; bounds: DateBounds },
): CourseReviewItem[] {
  return items.filter((item) =>
    matchesQuery(filters.query, item.title, item.instructorName, item.category, item.shortDescription)
    && (filters.category === 'all' || item.category.trim().toLowerCase() === filters.category.trim().toLowerCase())
    && (filters.instructor === 'all' || (filters.instructor === 'verified') === item.instructorVerified)
    && (filters.price === 'all' || (filters.price === 'paid') === item.price > 0)
    && isWithinDateBounds(toMillis(item.submittedAt), filters.bounds));
}

/** Distinct course categories in the queue, A–Z, for the Category filter. */
export function adminCourseCategoryOptions(items: readonly CourseReviewItem[]): AdminSortOption<string>[] {
  const byKey = new Map<string, string>();
  items.forEach((item) => {
    const name = item.category.trim();
    if (name && !byKey.has(name.toLowerCase())) byKey.set(name.toLowerCase(), name);
  });
  return [...byKey.values()].sort((a, b) => compareText(a, b, 'ascending')).map((name) => ({ value: name, label: name }));
}

// ── Pending approvals ────────────────────────────────────────────────────────────────────────────────────────────────

export type AdminPendingQueueSort = 'oldest' | 'most' | 'name_asc' | 'section';
/** The queue whose oldest item has waited longest first, so nothing sits forgotten. */
export const DEFAULT_ADMIN_PENDING_QUEUE_SORT: AdminPendingQueueSort = 'oldest';
export const ADMIN_PENDING_QUEUE_SORT_OPTIONS: AdminSortOption<AdminPendingQueueSort>[] = [
  { value: 'oldest', label: 'Waiting longest' },
  { value: 'most', label: 'Most waiting' },
  { value: 'name_asc', label: 'Queue name A–Z' },
  { value: 'section', label: 'Section order' },
];

/** Oldest submission among a queue's loaded items, in ms; null when none is dated or the queue failed. */
export function oldestPendingMs(queue: PendingApprovalQueue): number | null {
  if (queue.status !== 'ready') return null;
  const dated = queue.items.map((item) => item.submittedAtMs ?? 0).filter((at) => at > 0);
  return dated.length ? Math.min(...dated) : null;
}

/**
 * Orders queues that are already in section order (filterPendingQueues); `labelOf` gives each queue's name.
 * Empty, undated and failed queues sort after the rest for "Waiting longest" and "Most waiting".
 */
export function sortAdminPendingQueues(queues: readonly PendingApprovalQueue[], sort: AdminPendingQueueSort, labelOf: (queue: PendingApprovalQueue) => string): PendingApprovalQueue[] {
  const position = new Map(queues.map((queue, index) => [queue.key, index]));
  const byPosition = (a: PendingApprovalQueue, b: PendingApprovalQueue) => (position.get(a.key) ?? 0) - (position.get(b.key) ?? 0);
  const countOf = (queue: PendingApprovalQueue): number | null => (queue.status === 'ready' && queue.count > 0 ? queue.count : null);
  const compare = (a: PendingApprovalQueue, b: PendingApprovalQueue): number => {
    switch (sort) {
      case 'most': return compareNumber(countOf(a), countOf(b), 'descending');
      case 'name_asc': return compareText(labelOf(a), labelOf(b), 'ascending');
      case 'section': return 0;
      case 'oldest':
      default: return compareNumber(oldestPendingMs(a), oldestPendingMs(b), 'ascending');
    }
  };
  return [...queues].sort((a, b) => compare(a, b) || byPosition(a, b));
}

/** Keeps queues whose name matches; otherwise only their matching items, dropping queues left with none. */
export function searchAdminPendingQueues(queues: readonly PendingApprovalQueue[], query: string, labelOf: (queue: PendingApprovalQueue) => string): PendingApprovalQueue[] {
  if (!query.trim()) return [...queues];
  return queues.flatMap((queue) => {
    if (matchesQuery(query, labelOf(queue))) return [queue];
    if (queue.status !== 'ready') return [];
    const items = queue.items.filter((item) => matchesQuery(query, item.title, item.subtitle));
    return items.length ? [{ ...queue, items }] : [];
  });
}
