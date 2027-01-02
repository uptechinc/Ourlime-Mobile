import { expect, test } from 'bun:test';

const { filterReportGroups, groupCommunityReports, isOpenReport } = await import('./communityReports.ts');

const report = (id, targetType, targetId, status = 'pending', extra = {}) => ({
  id, targetType, targetId, status, title: `Title ${targetId}`, reportedBy: 'u', reporterName: 'Ana', reason: 'spam', details: '', reportedAt: '', assignedTo: null, ...extra,
});

test('groups reports by the content they are about', () => {
  const groups = groupCommunityReports([report('1', 'post', 'a'), report('2', 'event', 'a'), report('3', 'post', 'a', 'resolved'), report('4', 'poll', ''), report('5', 'poll', '')]);
  expect(groups.map((group) => group.reports.map((item) => item.id))).toEqual([['1', '3'], ['2'], ['4'], ['5']]);
  expect(groups[0].reports.filter(isOpenReport).map((item) => item.id)).toEqual(['1']);
});

test('filters by any report in the group', () => {
  const groups = groupCommunityReports([report('1', 'post', 'a'), report('2', 'post', 'a', 'resolved', { reporterName: 'Kai' }), report('3', 'post', 'b')]);
  expect(filterReportGroups(groups, 'resolved', '').map((group) => group.targetId)).toEqual(['a']);
  expect(filterReportGroups(groups, 'all', ' kai ').map((group) => group.targetId)).toEqual(['a']);
  expect(filterReportGroups(groups, 'all', 'title b').map((group) => group.targetId)).toEqual(['b']);
  expect(filterReportGroups(groups, 'dismissed', '')).toEqual([]);
});
