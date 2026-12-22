/**
 * "Sort by" options and filters for the moderation and safety admin lists (Moderation tabs, Child Safety cases,
 * Activity logs, Security). Each option combines a column and a direction ("Newest first", "Name A–Z"), matching the
 * website's sortable columns. Built on the shared listSort helpers, so empty values always sort last.
 */
import { compareDate, compareNumber, compareText, matchesQuery, sortList, toMillis, type SortDirection } from './listSort';

export type SortOption<Value extends string, Column extends string> = { value: Value; label: string; column: Column; direction: SortDirection };

type Comparators<T, Column extends string> = Record<Column, (a: T, b: T, direction: SortDirection) => number>;

/** Sorts by the chosen option (or the first option when the value is unknown), ties broken by `tieBreaker`. */
function sortByOption<T, Value extends string, Column extends string>(
  items: readonly T[],
  options: readonly SortOption<Value, Column>[],
  value: Value,
  comparators: Comparators<T, Column>,
  tieBreaker: (a: T, b: T) => number,
): T[] {
  const option = options.find((candidate) => candidate.value === value) ?? options[0];
  return sortList(items, { column: option.column, direction: option.direction }, comparators, tieBreaker);
}

/** Options for a FilterSheet group: `{ value, label }` only. */
export function toSortGroupOptions<Value extends string, Column extends string>(options: readonly SortOption<Value, Column>[]): { value: Value; label: string }[] {
  return options.map(({ value, label }) => ({ value, label }));
}

/** Finds a known sort value (e.g. read back from the Filters sheet), or the default. */
export function readSortValue<Value extends string, Column extends string>(options: readonly SortOption<Value, Column>[], value: string | undefined, fallback: Value): Value {
  return options.find((option) => option.value === value)?.value ?? fallback;
}

/** True when the date falls inside the range; with no range everything matches, and undated items never match a range. */
export function isWithinDateRange(value: unknown, startDate: Date | null, endDate: Date | null): boolean {
  if (!startDate && !endDate) return true;
  const ms = toMillis(value);
  if (!ms) return false;
  if (startDate && ms < startDate.getTime()) return false;
  if (endDate && ms > endDate.getTime()) return false;
  return true;
}

// ---------- Moderation: reports ----------

export type ReportSortValue = 'newest' | 'oldest' | 'severity_high' | 'severity_low' | 'reason_asc' | 'type_asc' | 'status_asc';
type ReportColumn = 'date' | 'severity' | 'reason' | 'type' | 'status';
export const REPORT_SORT_OPTIONS: SortOption<ReportSortValue, ReportColumn>[] = [
  { value: 'newest', label: 'Newest first', column: 'date', direction: 'descending' },
  { value: 'oldest', label: 'Oldest first', column: 'date', direction: 'ascending' },
  { value: 'severity_high', label: 'Most severe first', column: 'severity', direction: 'descending' },
  { value: 'severity_low', label: 'Least severe first', column: 'severity', direction: 'ascending' },
  { value: 'reason_asc', label: 'Reason A–Z', column: 'reason', direction: 'ascending' },
  { value: 'type_asc', label: 'Content type A–Z', column: 'type', direction: 'ascending' },
  { value: 'status_asc', label: 'Status A–Z', column: 'status', direction: 'ascending' },
];
export const DEFAULT_REPORT_SORT: ReportSortValue = 'severity_high';

export type SortableReport = { createdAtMs: number; severity: string; reason: string; contentType: string; status: string };
const SEVERITY_RANK: Record<string, number> = { low: 1, medium: 2, high: 3, critical: 4 };

export function sortReports<T extends SortableReport>(reports: readonly T[], sort: ReportSortValue): T[] {
  return sortByOption(reports, REPORT_SORT_OPTIONS, sort, {
    date: (a, b, direction) => compareDate(a.createdAtMs, b.createdAtMs, direction),
    severity: (a, b, direction) => compareNumber(SEVERITY_RANK[a.severity] ?? null, SEVERITY_RANK[b.severity] ?? null, direction),
    reason: (a, b, direction) => compareText(a.reason, b.reason, direction),
    type: (a, b, direction) => compareText(a.contentType, b.contentType, direction),
    status: (a, b, direction) => compareText(a.status, b.status, direction),
  }, (a, b) => compareDate(a.createdAtMs, b.createdAtMs, 'descending'));
}

export type FilterableReport = SortableReport & { reporterName: string; description: string; targetId: string; reporterId: string };
export type ReportFilters = { query: string; status: string; severity: string; contentType: string; startDate: Date | null; endDate: Date | null };

export function filterReports<T extends FilterableReport>(reports: readonly T[], filters: ReportFilters): T[] {
  return reports.filter((report) =>
    (filters.status === 'all' || report.status === filters.status)
    && (filters.severity === 'all' || report.severity === filters.severity)
    && (filters.contentType === 'all' || report.contentType === filters.contentType)
    && matchesQuery(filters.query, report.reason, report.contentType, report.reporterName, report.status, report.targetId, report.description, report.reporterId)
    && isWithinDateRange(report.createdAtMs, filters.startDate, filters.endDate));
}

// ---------- Moderation: content restoration appeals ----------

export type AppealSortValue = 'newest' | 'oldest' | 'author_asc' | 'type_asc';
type AppealColumn = 'date' | 'author' | 'type';
export const APPEAL_SORT_OPTIONS: SortOption<AppealSortValue, AppealColumn>[] = [
  { value: 'newest', label: 'Newest first', column: 'date', direction: 'descending' },
  { value: 'oldest', label: 'Oldest first', column: 'date', direction: 'ascending' },
  { value: 'author_asc', label: 'Author A–Z', column: 'author', direction: 'ascending' },
  { value: 'type_asc', label: 'Content type A–Z', column: 'type', direction: 'ascending' },
];
export const DEFAULT_APPEAL_SORT: AppealSortValue = 'newest';

export type SortableAppeal = { createdAt: string; contentType: string; authorName?: string; authorEmail?: string; authorId: string };
export const appealAuthor = (appeal: SortableAppeal): string => appeal.authorName || appeal.authorEmail || appeal.authorId;

export function sortAppeals<T extends SortableAppeal>(appeals: readonly T[], sort: AppealSortValue): T[] {
  return sortByOption(appeals, APPEAL_SORT_OPTIONS, sort, {
    date: (a, b, direction) => compareDate(a.createdAt, b.createdAt, direction),
    author: (a, b, direction) => compareText(appealAuthor(a), appealAuthor(b), direction),
    type: (a, b, direction) => compareText(a.contentType, b.contentType, direction),
  }, (a, b) => compareDate(a.createdAt, b.createdAt, 'descending'));
}

// ---------- Moderation: deleted content ----------

export type DeletedSortValue = 'newest' | 'oldest' | 'title_asc' | 'title_desc' | 'type_asc';
type DeletedColumn = 'date' | 'title' | 'type';
export const DELETED_SORT_OPTIONS: SortOption<DeletedSortValue, DeletedColumn>[] = [
  { value: 'newest', label: 'Newest deleted first', column: 'date', direction: 'descending' },
  { value: 'oldest', label: 'Oldest deleted first', column: 'date', direction: 'ascending' },
  { value: 'title_asc', label: 'Title A–Z', column: 'title', direction: 'ascending' },
  { value: 'title_desc', label: 'Title Z–A', column: 'title', direction: 'descending' },
  { value: 'type_asc', label: 'Content type A–Z', column: 'type', direction: 'ascending' },
];
export const DEFAULT_DELETED_SORT: DeletedSortValue = 'newest';

export type SortableDeletedContent = { deletedAt: string | null; contentTitle: string; contentType: string };

export function sortDeletedContent<T extends SortableDeletedContent>(records: readonly T[], sort: DeletedSortValue): T[] {
  return sortByOption(records, DELETED_SORT_OPTIONS, sort, {
    date: (a, b, direction) => compareDate(a.deletedAt, b.deletedAt, direction),
    title: (a, b, direction) => compareText(a.contentTitle, b.contentTitle, direction),
    type: (a, b, direction) => compareText(a.contentType, b.contentType, direction),
  }, (a, b) => compareDate(a.deletedAt, b.deletedAt, 'descending'));
}

// ---------- Moderation: E-Hub ratings ----------

export type RatingSortValue = 'newest' | 'oldest' | 'stars_high' | 'stars_low' | 'reviewer_asc';
type RatingColumn = 'date' | 'stars' | 'reviewer';
export const RATING_SORT_OPTIONS: SortOption<RatingSortValue, RatingColumn>[] = [
  { value: 'newest', label: 'Newest first', column: 'date', direction: 'descending' },
  { value: 'oldest', label: 'Oldest first', column: 'date', direction: 'ascending' },
  { value: 'stars_high', label: 'Most stars first', column: 'stars', direction: 'descending' },
  { value: 'stars_low', label: 'Fewest stars first', column: 'stars', direction: 'ascending' },
  { value: 'reviewer_asc', label: 'Reviewer A–Z', column: 'reviewer', direction: 'ascending' },
];
export const DEFAULT_RATING_SORT: RatingSortValue = 'newest';

export type SortableRating = { createdAtMs: number; stars: number; reviewerName: string };

export function sortRatings<T extends SortableRating>(ratings: readonly T[], sort: RatingSortValue): T[] {
  return sortByOption(ratings, RATING_SORT_OPTIONS, sort, {
    date: (a, b, direction) => compareDate(a.createdAtMs, b.createdAtMs, direction),
    stars: (a, b, direction) => compareNumber(a.stars, b.stars, direction),
    reviewer: (a, b, direction) => compareText(a.reviewerName, b.reviewerName, direction),
  }, (a, b) => compareDate(a.createdAtMs, b.createdAtMs, 'descending'));
}

// ---------- Child Safety cases ----------

export type ChildSafetySortValue = 'newest' | 'oldest' | 'priority_high' | 'priority_low' | 'updated' | 'reference_asc';
type ChildSafetyColumn = 'created' | 'updated' | 'priority' | 'reference';
export const CHILD_SAFETY_SORT_OPTIONS: SortOption<ChildSafetySortValue, ChildSafetyColumn>[] = [
  { value: 'newest', label: 'Newest first', column: 'created', direction: 'descending' },
  { value: 'oldest', label: 'Oldest first', column: 'created', direction: 'ascending' },
  { value: 'priority_high', label: 'Highest priority first', column: 'priority', direction: 'descending' },
  { value: 'priority_low', label: 'Lowest priority first', column: 'priority', direction: 'ascending' },
  { value: 'updated', label: 'Recently updated', column: 'updated', direction: 'descending' },
  { value: 'reference_asc', label: 'Reference A–Z', column: 'reference', direction: 'ascending' },
];
export const DEFAULT_CHILD_SAFETY_SORT: ChildSafetySortValue = 'newest';

export type SortableChildSafetyCase = { createdAt: string; updatedAt: string; priority: string; reference: string };
const PRIORITY_RANK: Record<string, number> = { standard: 1, medium: 2, high: 3, critical: 4 };

export function sortChildSafetyCases<T extends SortableChildSafetyCase>(cases: readonly T[], sort: ChildSafetySortValue): T[] {
  return sortByOption(cases, CHILD_SAFETY_SORT_OPTIONS, sort, {
    created: (a, b, direction) => compareDate(a.createdAt, b.createdAt, direction),
    updated: (a, b, direction) => compareDate(a.updatedAt, b.updatedAt, direction),
    priority: (a, b, direction) => compareNumber(PRIORITY_RANK[a.priority] ?? null, PRIORITY_RANK[b.priority] ?? null, direction),
    reference: (a, b, direction) => compareText(a.reference, b.reference, direction),
  }, (a, b) => compareDate(a.createdAt, b.createdAt, 'descending'));
}

// ---------- Activity logs ----------

export type ActivityLogSortValue = 'newest' | 'oldest' | 'actor_asc' | 'action_asc' | 'resource_asc';
type ActivityLogColumn = 'time' | 'actor' | 'action' | 'resource';
export const ACTIVITY_LOG_SORT_OPTIONS: SortOption<ActivityLogSortValue, ActivityLogColumn>[] = [
  { value: 'newest', label: 'Newest first', column: 'time', direction: 'descending' },
  { value: 'oldest', label: 'Oldest first', column: 'time', direction: 'ascending' },
  { value: 'actor_asc', label: 'Actor A–Z', column: 'actor', direction: 'ascending' },
  { value: 'action_asc', label: 'Action A–Z', column: 'action', direction: 'ascending' },
  { value: 'resource_asc', label: 'Resource A–Z', column: 'resource', direction: 'ascending' },
];
export const DEFAULT_ACTIVITY_LOG_SORT: ActivityLogSortValue = 'newest';

export type SortableActivityLog = { timestamp: string; username?: string; action: string; resource: string };

export function sortActivityLogs<T extends SortableActivityLog>(logs: readonly T[], sort: ActivityLogSortValue): T[] {
  return sortByOption(logs, ACTIVITY_LOG_SORT_OPTIONS, sort, {
    time: (a, b, direction) => compareDate(a.timestamp, b.timestamp, direction),
    actor: (a, b, direction) => compareText(a.username, b.username, direction),
    action: (a, b, direction) => compareText(a.action, b.action, direction),
    resource: (a, b, direction) => compareText(a.resource, b.resource, direction),
  }, (a, b) => compareDate(a.timestamp, b.timestamp, 'descending'));
}

// ---------- Security: IP rules, account whitelist, audit ----------

export type IpRuleSortValue = 'newest' | 'oldest' | 'ip_asc' | 'type_asc';
type IpRuleColumn = 'added' | 'ip' | 'type';
export const IP_RULE_SORT_OPTIONS: SortOption<IpRuleSortValue, IpRuleColumn>[] = [
  { value: 'newest', label: 'Newest first', column: 'added', direction: 'descending' },
  { value: 'oldest', label: 'Oldest first', column: 'added', direction: 'ascending' },
  { value: 'ip_asc', label: 'IP address A–Z', column: 'ip', direction: 'ascending' },
  { value: 'type_asc', label: 'Blocklist first', column: 'type', direction: 'ascending' },
];
export const DEFAULT_IP_RULE_SORT: IpRuleSortValue = 'newest';

export type SortableIpRule = { ip: string; type: string; label?: string; createdAt?: string };

export function sortIpRules<T extends SortableIpRule>(rules: readonly T[], sort: IpRuleSortValue): T[] {
  return sortByOption(rules, IP_RULE_SORT_OPTIONS, sort, {
    added: (a, b, direction) => compareDate(a.createdAt, b.createdAt, direction),
    ip: (a, b, direction) => compareText(a.ip, b.ip, direction),
    type: (a, b, direction) => compareText(a.type, b.type, direction),
  }, (a, b) => compareText(a.ip, b.ip, 'ascending'));
}

export function filterIpRules<T extends SortableIpRule>(rules: readonly T[], filters: { type: string; query: string }): T[] {
  return rules.filter((rule) => (filters.type === 'all' || rule.type === filters.type) && matchesQuery(filters.query, rule.ip, rule.label));
}

export type WhitelistSortValue = 'newest' | 'oldest' | 'account_asc';
type WhitelistColumn = 'added' | 'account';
export const WHITELIST_SORT_OPTIONS: SortOption<WhitelistSortValue, WhitelistColumn>[] = [
  { value: 'newest', label: 'Newest first', column: 'added', direction: 'descending' },
  { value: 'oldest', label: 'Oldest first', column: 'added', direction: 'ascending' },
  { value: 'account_asc', label: 'Account A–Z', column: 'account', direction: 'ascending' },
];
export const DEFAULT_WHITELIST_SORT: WhitelistSortValue = 'newest';

export type SortableWhitelistEntry = { userId: string; email?: string; userName?: string; reason?: string; addedAt?: string };
export const whitelistAccount = (entry: SortableWhitelistEntry): string => entry.email || entry.userName || entry.userId;
/** Identity for one whitelist entry; user IDs can be blank or repeated for email-only entries added on the website. */
export const whitelistEntryKey = (entry: SortableWhitelistEntry): string => `${entry.userId}|${entry.email ?? ''}|${entry.addedAt ?? ''}`;

export function sortWhitelist<T extends SortableWhitelistEntry>(entries: readonly T[], sort: WhitelistSortValue): T[] {
  return sortByOption(entries, WHITELIST_SORT_OPTIONS, sort, {
    added: (a, b, direction) => compareDate(a.addedAt, b.addedAt, direction),
    account: (a, b, direction) => compareText(whitelistAccount(a), whitelistAccount(b), direction),
  }, (a, b) => compareText(whitelistAccount(a), whitelistAccount(b), 'ascending'));
}

export function filterWhitelist<T extends SortableWhitelistEntry>(entries: readonly T[], query: string): T[] {
  return entries.filter((entry) => matchesQuery(query, entry.email, entry.userName, entry.userId, entry.reason));
}

export type SecurityAuditSortValue = 'newest' | 'oldest' | 'action_asc';
type SecurityAuditColumn = 'time' | 'action';
export const SECURITY_AUDIT_SORT_OPTIONS: SortOption<SecurityAuditSortValue, SecurityAuditColumn>[] = [
  { value: 'newest', label: 'Newest first', column: 'time', direction: 'descending' },
  { value: 'oldest', label: 'Oldest first', column: 'time', direction: 'ascending' },
  { value: 'action_asc', label: 'Action A–Z', column: 'action', direction: 'ascending' },
];
export const DEFAULT_SECURITY_AUDIT_SORT: SecurityAuditSortValue = 'newest';

export type SortableSecurityAudit = { action: string; adminId: string; targetUserId: string; timestamp: string | null };

export function sortSecurityAudit<T extends SortableSecurityAudit>(entries: readonly T[], sort: SecurityAuditSortValue): T[] {
  return sortByOption(entries, SECURITY_AUDIT_SORT_OPTIONS, sort, {
    time: (a, b, direction) => compareDate(a.timestamp, b.timestamp, direction),
    action: (a, b, direction) => compareText(a.action, b.action, direction),
  }, (a, b) => compareDate(a.timestamp, b.timestamp, 'descending'));
}

export function filterSecurityAudit<T extends SortableSecurityAudit>(entries: readonly T[], query: string): T[] {
  return entries.filter((entry) => matchesQuery(query, entry.action, entry.action.replace(/_/g, ' '), entry.adminId, entry.targetUserId));
}
