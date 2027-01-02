/**
 * Pure Jobs rules shared by the job forms and JobDataService, the same rules as the website's lib/job/JobRules.ts.
 * No Firebase imports, so they can be unit tested (lib/services/JobRules.test.mjs).
 */
import { isBlockedFromJobs, readJobCompany, readJobDeliverables, statusWhenPublishingDraft, statusWhenReopening, type JobsActivity } from '@/lib/job/jobListing';

type StoredFields = { [field: string]: unknown };
const readFields = (value: unknown): StoredFields => (value && typeof value === 'object' && !Array.isArray(value) ? value as StoredFields : {});
const readText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const hasTextEntry = (value: unknown): boolean => Array.isArray(value) && value.some((entry) => readText(entry) !== '');

/** A stored date (Timestamp, `{ seconds }`, ISO string or epoch ms) in milliseconds, or null when unset or invalid. */
export function readJobMilliseconds(value: unknown): number | null {
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value).getTime();
    return value !== '' && Number.isFinite(parsed) ? parsed : null;
  }
  const { seconds, _seconds } = readFields(value);
  const stored = seconds ?? _seconds;
  return typeof stored === 'number' ? stored * 1000 : null;
}

/** What to tell a member an administrator has blocked from posting or applying, or '' when they are not blocked. */
export function getJobsBlockMessage(user: unknown, activity: JobsActivity, now: number): string {
  if (!isBlockedFromJobs(user, activity, now)) return '';
  const profile = readFields(user);
  const action = activity === 'posting' ? 'posting jobs' : 'applying for jobs';
  const endsAt = readJobMilliseconds(activity === 'posting' ? profile.jobPostingDisabledUntil : profile.jobApplyingDisabledUntil);
  const until = endsAt !== null && endsAt > now ? ` until ${new Date(endsAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}` : '';
  return `An administrator has stopped you from ${action}${until}.`;
}

export type JobStateAction = 'close' | 'archive' | 'reopen' | 'publish' | 'pause' | 'resume';

/**
 * The statuses each poster action starts from. A draft can only be published and a rejected job only sent for review
 * again, so neither can go round the review by being closed and reopened; a job in review, or one an administrator
 * removed, has no action.
 */
const JOB_ACTION_SOURCES: { readonly [action in JobStateAction]: readonly string[] } = {
  publish: ['draft', 'rejected'],
  pause: ['published'],
  resume: ['paused'],
  close: ['published', 'active', 'paused', 'expired'],
  archive: ['published', 'active', 'paused', 'closed', 'expired'],
  reopen: ['closed', 'archived', 'active'],
};

/**
 * The status a poster's action stores, or null when the job can't make that move. `approvedAt` is when an administrator
 * approved the job: without it, a professional job goes to review before it is back up.
 */
export function resolveJobAction(job: { type?: unknown; status?: unknown; approvedAt?: unknown }, action: JobStateAction): string | null {
  if (!JOB_ACTION_SOURCES[action].includes(readText(job.status) || 'published')) return null;
  if (action === 'publish') return job.status === 'rejected' ? 'pending_review' : statusWhenPublishingDraft(job.type);
  if (action === 'close') return 'closed';
  if (action === 'archive') return 'archived';
  return action === 'pause' ? 'paused' : statusWhenReopening(job.type, job.approvedAt);
}

export type StoredJob = { basic_info?: unknown; details?: unknown; category_specific?: unknown };

/** What a saved draft or rejected job still needs before it can be sent on: the checks the job forms make before a submission. */
export function getDraftProblems(job: StoredJob, now: number): string[] {
  const info = readFields(job.basic_info);
  const details = readFields(job.details);
  const pay = readFields(info.priceRange);
  const location = readFields(info.location);
  const isQuickTask = info.type === 'quickTask';
  const from = Number(pay.from);
  const to = Number(pay.to);
  const closesAt = readJobMilliseconds(info.closingDate);
  const problems: string[] = [];
  if (!readText(info.title)) problems.push('Add a title.');
  if (!readText(info.description)) problems.push('Add a description.');
  if (!readText(info.category)) problems.push('Add a category.');
  if (!isQuickTask && !readJobCompany(job.category_specific).name) problems.push('Add the company name.');
  if (!(from > 0) || !(to > 0)) problems.push('Enter pay above zero.');
  else if (from > to) problems.push('The lowest pay cannot be more than the highest.');
  if (closesAt !== null && closesAt <= now) problems.push('Pick a closing date in the future.');
  if (['onsite', 'on-site', 'hybrid'].includes(readText(location.type)) && !(readText(location.address) && readText(location.city) && readText(location.country))) {
    problems.push('Add the address, city and country.');
  }
  if (!isQuickTask) {
    if (readJobDeliverables(job.details, job.category_specific).length === 0) problems.push('Add at least one responsibility.');
    if (!hasTextEntry(details.requirements)) problems.push('Add at least one requirement.');
    if (!hasTextEntry(details.skills)) problems.push('Add at least one skill.');
  }
  return problems;
}

/** Why a listing is not on the board after an administrator looked at it, or '' for any other status. */
export function getModerationNotice(status: string, reason: string): string {
  const outcome = status === 'rejected' ? 'An administrator did not approve this listing.' : status === 'removed' ? 'An administrator removed this listing.' : '';
  if (!outcome) return '';
  return reason.trim() ? `${outcome} Reason: ${reason.trim()}` : outcome;
}

const PRIVATE_JOB_STATUSES: readonly string[] = ['draft', 'pending_review', 'rejected', 'removed', 'deleted'];
export type JobAvailability = 'open' | 'closed' | 'gone';

/** What a job link shows this person. Listings that are not public are 'gone' for everyone but their poster. */
export function getJobAvailability(info: { userId: string; status?: string; closingDate?: unknown }, viewerId: string, now: number): JobAvailability {
  const status = info.status || 'published';
  if (PRIVATE_JOB_STATUSES.includes(status) && info.userId !== viewerId) return 'gone';
  const closesAt = readJobMilliseconds(info.closingDate);
  return status === 'published' && (closesAt === null || closesAt >= now) ? 'open' : 'closed';
}

/** Whether a screening question was left without an answer. */
export function hasUnansweredQuestion(questionIds: readonly string[], answers: { [questionId: string]: string | string[] } | undefined): boolean {
  return questionIds.some((questionId) => {
    const answer = answers?.[questionId];
    return Array.isArray(answer) ? !hasTextEntry(answer) : !readText(answer);
  });
}

type AnswerableQuestion = { id: string; options?: readonly string[] };

/**
 * The answers that still fit the job's questions. A saved application draft can hold answers to questions the poster
 * has since removed, or options that are no longer offered; the form can't show those, so they must not be sent.
 */
export function keepCurrentAnswers(questions: readonly AnswerableQuestion[], answers: { [questionId: string]: string | string[] }): { [questionId: string]: string | string[] } {
  const kept: { [questionId: string]: string | string[] } = {};
  questions.forEach(({ id, options }) => {
    const answer = answers[id];
    if (answer === undefined) return;
    if (!options?.length) { if (typeof answer === 'string') kept[id] = answer; return; }
    if (Array.isArray(answer)) kept[id] = answer.filter((option) => options.includes(option));
    else if (options.includes(answer)) kept[id] = answer;
  });
  return kept;
}

export type ApplicantInterview = { scheduledAtMs: number; duration: number; type: string; location: string; notes: string };

/** The interview to show for each application: the most recently created one that is still scheduled. */
export function pickLatestInterviews(interviews: readonly unknown[]): Map<string, ApplicantInterview> {
  const latest = new Map<string, { createdAtMs: number; interview: ApplicantInterview }>();
  interviews.forEach((entry) => {
    const stored = readFields(entry);
    const applicationId = readText(stored.applicationId);
    const scheduledAtMs = readJobMilliseconds(stored.scheduledAt);
    if (!applicationId || stored.status !== 'scheduled' || scheduledAtMs === null) return;
    const createdAtMs = readJobMilliseconds(stored.createdAt) ?? 0;
    const current = latest.get(applicationId);
    if (current && current.createdAtMs >= createdAtMs) return;
    latest.set(applicationId, {
      createdAtMs,
      interview: { scheduledAtMs, duration: Number(stored.duration) || 30, type: readText(stored.type) || 'video', location: readText(stored.location), notes: readText(stored.notes) },
    });
  });
  return new Map([...latest].map(([applicationId, { interview }]) => [applicationId, interview]));
}

/**
 * Status changes the job's poster may make: pending -> reviewing -> interviewing -> offer -> accepted, or rejected
 * along the way. 'withdrawn' is the applicant's own action (the Firestore rules refuse it from the poster), and final
 * statuses stay final.
 */
export const EMPLOYER_APPLICATION_TRANSITIONS: { readonly [status: string]: readonly string[] } = {
  pending: ['reviewing', 'rejected'],
  reviewing: ['interviewing', 'offer', 'accepted', 'rejected'],
  interviewing: ['offer', 'accepted', 'rejected'],
  offer: ['accepted', 'rejected'],
  accepted: [],
  rejected: [],
  withdrawn: [],
  job_withdrawn: [],
};

export function canEmployerChangeApplicationStatus(previousStatus: unknown, nextStatus: unknown): boolean {
  if (typeof previousStatus !== 'string' || typeof nextStatus !== 'string') return false;
  if (!Object.prototype.hasOwnProperty.call(EMPLOYER_APPLICATION_TRANSITIONS, previousStatus)) return false;
  return EMPLOYER_APPLICATION_TRANSITIONS[previousStatus].includes(nextStatus);
}

export type JobManageTab = 'active' | 'drafts' | 'closed';
export const JOB_MANAGE_TABS: readonly { id: JobManageTab; label: string }[] = [{ id: 'active', label: 'Active' }, { id: 'drafts', label: 'Drafts' }, { id: 'closed', label: 'Closed' }];

/** The group of My listings a job belongs to (website getJobManageTab). */
export function getJobManageTab(status: string): JobManageTab {
  if (status === 'draft' || status === 'pending_review') return 'drafts';
  return !status || status === 'published' || status === 'active' ? 'active' : 'closed';
}

export type ManagedJobSelection = { tab: JobManageTab | null; jobId: string };

/** Keeps the chosen listing and shows the group it is in now; when it is gone, the first one of the open group. */
export function selectManagedJob(jobs: readonly { id: string; status: string }[], current: ManagedJobSelection): ManagedJobSelection {
  const kept = jobs.find((job) => job.id === current.jobId);
  if (kept) return { tab: getJobManageTab(kept.status), jobId: kept.id };
  const firstIn = (tab: JobManageTab): string => jobs.find((job) => getJobManageTab(job.status) === tab)?.id ?? '';
  const tab = current.tab ?? JOB_MANAGE_TABS.find((option) => firstIn(option.id))?.id ?? null;
  return { tab, jobId: tab ? firstIn(tab) : '' };
}

/** Applicants may withdraw while their application is still pending or being reviewed. */
export function canApplicantWithdraw(status: unknown): boolean {
  return status === 'pending' || status === 'reviewing';
}

/**
 * A closing date picked on the calendar (any time of that day) as the last second of that local day, so the job stays
 * open through the whole picked day, as on the website.
 */
export function endOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 0);
}
