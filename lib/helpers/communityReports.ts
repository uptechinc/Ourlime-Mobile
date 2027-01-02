import type { CommunityReportItem, CommunityReportStatus, CommunityReportTarget } from '@/lib/types/community';

/** All reports about one post, event or poll. */
export type CommunityReportGroup = {
  key: string;
  targetId: string;
  targetType: CommunityReportTarget;
  title: string;
  reports: CommunityReportItem[];
};

export const isOpenReport = (report: Pick<CommunityReportItem, 'status'>): boolean => report.status === 'pending' || report.status === 'in_review';

/** Groups reports by what they are about, in the order given. A report that names no content stays on its own. */
export function groupCommunityReports(reports: readonly CommunityReportItem[]): CommunityReportGroup[] {
  const groups = new Map<string, CommunityReportGroup>();
  reports.forEach((report) => {
    const key = `${report.targetType}-${report.targetId || report.id}`;
    const group = groups.get(key);
    if (group) group.reports.push(report);
    else groups.set(key, { key, targetId: report.targetId, targetType: report.targetType, title: report.title, reports: [report] });
  });
  return [...groups.values()];
}

/** A group stays when any of its reports has the status and its title or any report matches the search (as on the website). */
export function filterReportGroups(groups: readonly CommunityReportGroup[], status: 'all' | CommunityReportStatus, search: string): CommunityReportGroup[] {
  const query = search.trim().toLowerCase();
  return groups.filter((group) =>
    (status === 'all' || group.reports.some((report) => report.status === status)) &&
    (!query || group.title.toLowerCase().includes(query) ||
      group.reports.some((report) => `${report.reporterName} ${report.reason} ${report.details}`.toLowerCase().includes(query))));
}
