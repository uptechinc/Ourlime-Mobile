/**
 * How a stored Jobs listing is read. The website, the app and the Cloud Functions use the same rules, and older
 * listings keep some details under other names. Copies: functions/src/web/shared/jobListing.ts and
 * Ourlime-Mobile/lib/job/jobListing.ts.
 */

type StoredRecord = Record<string, unknown>;

const readRecord = (value: unknown): StoredRecord =>
  value && typeof value === 'object' && !Array.isArray(value) ? value as StoredRecord : {};
const readText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

export type JobCompany = { name: string; logo: string; industry: string; size: string; description: string };

/** The company a job was posted for. Every field is '' when the poster left it out, as on most quick tasks. */
export function readJobCompany(categorySpecific: unknown): JobCompany {
  const stored = readRecord(categorySpecific);
  const sources = [readRecord(stored.companyDetails), readRecord(stored.company), stored];
  const pick = (field: string): string => sources.map((source) => readText(source[field])).find(Boolean) ?? '';
  return { name: pick('name'), logo: pick('logo'), industry: pick('industry'), size: pick('size'), description: pick('description') };
}

/** The responsibilities or deliverables of a job: professional jobs keep them in details, quick tasks in category_specific. */
export function readJobDeliverables(details: unknown, categorySpecific: unknown): string[] {
  const lists = [readRecord(details).deliverables, readRecord(categorySpecific).deliverables];
  return lists.map((list) => (Array.isArray(list) ? list.map(readText).filter(Boolean) : [])).find((list) => list.length > 0) ?? [];
}

/** 'hourly' or 'fixed' and so on. Quick tasks posted before December 2026 saved only category_specific.paymentType. */
export function readJobPaymentPeriod(basicInfo: unknown, categorySpecific: unknown): string {
  const info = readRecord(basicInfo);
  const paymentPeriod = readText(info.paymentPeriod);
  const paymentType = readText(readRecord(categorySpecific).paymentType);
  if (info.type === 'quickTask' && paymentType === 'hourly' && (paymentPeriod === '' || paymentPeriod === 'fixed')) return 'hourly';
  return paymentPeriod || 'fixed';
}

const toMilliseconds = (value: unknown): number | null => {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value).getTime();
    return Number.isNaN(parsed) ? null : parsed;
  }
  const stored = readRecord(value);
  const seconds = stored.seconds ?? stored._seconds;
  return typeof seconds === 'number' ? seconds * 1000 : null;
};

export type JobsActivity = 'posting' | 'applying';

/** Whether an administrator has blocked this member from posting or applying. A block with an end date stops by itself. */
export function isBlockedFromJobs(user: unknown, activity: JobsActivity, now: number): boolean {
  const profile = readRecord(user);
  if (profile.jobsSuspended === true || profile.isJobsSuspended === true) return true;
  const [flag, until] = activity === 'posting'
    ? [profile.isJobPostingDisabled, profile.jobPostingDisabledUntil]
    : [profile.isJobApplyingDisabled, profile.jobApplyingDisabledUntil];
  if (flag !== true) return false;
  const endsAt = toMilliseconds(until);
  return endsAt === null || endsAt > now;
}

/** Publishing a draft: a professional job goes to the administrators first, a quick task goes straight up. */
export function statusWhenPublishingDraft(jobType: unknown): 'published' | 'pending_review' {
  return jobType === 'quickTask' ? 'published' : 'pending_review';
}

/**
 * Putting a paused, closed or archived job back up. Only a quick task, or a job an administrator has approved
 * (basic_info.approvedAt, stamped by the notifyJobReview Cloud Function), goes straight up; any other goes to the
 * administrators first.
 */
export function statusWhenReopening(jobType: unknown, approvedAt: unknown): 'published' | 'pending_review' {
  return jobType === 'quickTask' || toMilliseconds(approvedAt) !== null ? 'published' : 'pending_review';
}

/** The id of a new screening question. Questions are read in id order, so this keeps them in the poster's order. */
export function screeningQuestionId(createdAt: number, index: number): string {
  return `${createdAt.toString(36)}-${String(index).padStart(3, '0')}`;
}
