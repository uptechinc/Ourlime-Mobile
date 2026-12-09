import { describe, expect, test } from 'bun:test';

const {
  REPORT_SORT_OPTIONS,
  filterIpRules,
  filterReports,
  filterSecurityAudit,
  filterWhitelist,
  isWithinDateRange,
  readSortValue,
  sortActivityLogs,
  sortAppeals,
  sortChildSafetyCases,
  sortDeletedContent,
  sortIpRules,
  sortRatings,
  sortReports,
  sortSecurityAudit,
  sortWhitelist,
  toSortGroupOptions,
  whitelistEntryKey,
} = await import('./adminSafetySort.ts');

const ids = (list) => list.map((item) => item.id).join('');
const noDates = { startDate: null, endDate: null };

describe('shared pieces', () => {
  test('sort group options carry value and label only; unknown values fall back', () => {
    expect(toSortGroupOptions(REPORT_SORT_OPTIONS)[0]).toEqual({ value: 'newest', label: 'Newest first' });
    expect(readSortValue(REPORT_SORT_OPTIONS, 'severity_high', 'newest')).toBe('severity_high');
    expect(readSortValue(REPORT_SORT_OPTIONS, 'bogus', 'newest')).toBe('newest');
  });
  test('date range: undated items never match a range', () => {
    const start = new Date('2026-01-01T00:00:00Z');
    expect(isWithinDateRange(0, null, null)).toBe(true);
    expect(isWithinDateRange(0, start, null)).toBe(false);
    expect(isWithinDateRange(Date.parse('2026-01-02T00:00:00Z'), start, null)).toBe(true);
    expect(isWithinDateRange('2025-12-31T00:00:00Z', start, null)).toBe(false);
  });
});

describe('reports', () => {
  const base = { reporterName: '', description: '', targetId: '', reporterId: '' };
  const reports = [
    { ...base, id: 'a', createdAtMs: Date.parse('2026-01-01T00:00:00Z'), severity: 'low', reason: 'spam', contentType: 'post', status: 'resolved' },
    { ...base, id: 'b', createdAtMs: Date.parse('2026-01-03T00:00:00Z'), severity: 'critical', reason: 'Abuse', contentType: 'comment', status: 'pending', reporterName: 'Amy' },
    { ...base, id: 'c', createdAtMs: 0, severity: 'high', reason: 'Scam', contentType: 'post', status: 'pending' },
  ];
  test('newest first with undated last; most severe first', () => {
    expect(ids(sortReports(reports, 'newest'))).toBe('bac');
    expect(ids(sortReports(reports, 'oldest'))).toBe('abc');
    expect(ids(sortReports(reports, 'severity_high'))).toBe('bca');
    expect(ids(sortReports(reports, 'reason_asc'))).toBe('bca');
  });
  test('filters by status, type, search and date', () => {
    const all = { query: '', status: 'all', severity: 'all', contentType: 'all', ...noDates };
    expect(ids(filterReports(reports, { ...all, status: 'pending' }))).toBe('bc');
    expect(ids(filterReports(reports, { ...all, contentType: 'post' }))).toBe('ac');
    expect(ids(filterReports(reports, { ...all, query: 'amy' }))).toBe('b');
    expect(ids(filterReports(reports, { ...all, startDate: new Date('2026-01-02T00:00:00Z') }))).toBe('b');
  });
});

describe('moderation tabs', () => {
  test('appeals: author falls back to email then ID', () => {
    const appeals = [
      { id: 'a', createdAt: '2026-01-01T00:00:00Z', contentType: 'post', authorId: 'zz' },
      { id: 'b', createdAt: '2026-01-02T00:00:00Z', contentType: 'blog', authorEmail: 'amy@x.com', authorId: 'u2' },
    ];
    expect(ids(sortAppeals(appeals, 'newest'))).toBe('ba');
    expect(ids(sortAppeals(appeals, 'author_asc'))).toBe('ba');
    expect(ids(sortAppeals(appeals, 'type_asc'))).toBe('ba');
  });
  test('deleted content: newest deletion first, unknown dates last', () => {
    const records = [
      { id: 'a', deletedAt: '2026-01-01T00:00:00Z', contentTitle: 'beta', contentType: 'post' },
      { id: 'b', deletedAt: null, contentTitle: 'Alpha', contentType: 'blog' },
      { id: 'c', deletedAt: '2026-01-03T00:00:00Z', contentTitle: 'gamma', contentType: 'lime' },
    ];
    expect(ids(sortDeletedContent(records, 'newest'))).toBe('cab');
    expect(ids(sortDeletedContent(records, 'oldest'))).toBe('acb');
    expect(ids(sortDeletedContent(records, 'title_desc'))).toBe('cab');
  });
  test('ratings: most and fewest stars, newest first on ties', () => {
    const ratings = [
      { id: 'a', createdAtMs: 100, stars: 5, reviewerName: 'b' },
      { id: 'b', createdAtMs: 300, stars: 1, reviewerName: 'a' },
      { id: 'c', createdAtMs: 200, stars: 5, reviewerName: 'c' },
    ];
    expect(ids(sortRatings(ratings, 'stars_high'))).toBe('cab');
    expect(ids(sortRatings(ratings, 'stars_low'))).toBe('bca');
    expect(ids(sortRatings(ratings, 'reviewer_asc'))).toBe('bac');
  });
});

describe('child safety', () => {
  const cases = [
    { id: 'a', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-05T00:00:00Z', priority: 'standard', reference: 'CS-2' },
    { id: 'b', createdAt: '2026-01-03T00:00:00Z', updatedAt: '2026-01-03T00:00:00Z', priority: 'critical', reference: 'CS-10' },
    { id: 'c', createdAt: '2026-01-02T00:00:00Z', updatedAt: '2026-01-02T00:00:00Z', priority: 'high', reference: 'CS-1' },
  ];
  test('newest, priority by rank, recently updated, reference in natural order', () => {
    expect(ids(sortChildSafetyCases(cases, 'newest'))).toBe('bca');
    expect(ids(sortChildSafetyCases(cases, 'priority_high'))).toBe('bca');
    expect(ids(sortChildSafetyCases(cases, 'priority_low'))).toBe('acb');
    expect(ids(sortChildSafetyCases(cases, 'updated'))).toBe('abc');
    expect(ids(sortChildSafetyCases(cases, 'reference_asc'))).toBe('cab');
  });
});

describe('activity logs', () => {
  test('newest first; actor A–Z with unknown actors last', () => {
    const logs = [
      { id: 'a', timestamp: '2026-01-01T00:00:00Z', username: 'zed', action: 'delete', resource: 'post' },
      { id: 'b', timestamp: '2026-01-03T00:00:00Z', action: 'create', resource: 'blog' },
      { id: 'c', timestamp: '', username: 'Amy', action: 'update', resource: 'user' },
    ];
    expect(ids(sortActivityLogs(logs, 'newest'))).toBe('bac');
    expect(ids(sortActivityLogs(logs, 'actor_asc'))).toBe('cab');
    expect(ids(sortActivityLogs(logs, 'resource_asc'))).toBe('bac');
  });
});

describe('security', () => {
  test('IP rules: blocklist first, natural IP order, type filter and search', () => {
    const rules = [
      { id: 'a', ip: '10.0.0.1', type: 'whitelist', label: 'Office', createdAt: '2026-01-01T00:00:00Z' },
      { id: 'b', ip: '2.2.2.2', type: 'blocklist', createdAt: '2026-01-02T00:00:00Z' },
    ];
    expect(ids(sortIpRules(rules, 'type_asc'))).toBe('ba');
    expect(ids(sortIpRules(rules, 'ip_asc'))).toBe('ba');
    expect(ids(sortIpRules(rules, 'newest'))).toBe('ba');
    expect(ids(filterIpRules(rules, { type: 'whitelist', query: '' }))).toBe('a');
    expect(ids(filterIpRules(rules, { type: 'all', query: 'office' }))).toBe('a');
  });
  test('whitelist: email-only entries with blank user IDs get distinct keys', () => {
    const entries = [
      { id: 'a', userId: '', email: 'b@x.com', addedAt: '2026-01-01T00:00:00Z' },
      { id: 'b', userId: '', email: 'a@x.com', addedAt: '2026-01-02T00:00:00Z' },
    ];
    expect(whitelistEntryKey(entries[0])).not.toBe(whitelistEntryKey(entries[1]));
    expect(ids(sortWhitelist(entries, 'account_asc'))).toBe('ba');
    expect(ids(sortWhitelist(entries, 'oldest'))).toBe('ab');
    expect(ids(filterWhitelist(entries, 'b@x'))).toBe('a');
  });
  test('audit: pending timestamps last; search reads action words', () => {
    const audit = [
      { id: 'a', action: 'settings_updated', adminId: 'x', targetUserId: '', timestamp: null },
      { id: 'b', action: 'ip_rule_added', adminId: 'y', targetUserId: '', timestamp: '2026-01-02T00:00:00Z' },
    ];
    expect(ids(sortSecurityAudit(audit, 'newest'))).toBe('ba');
    expect(ids(sortSecurityAudit(audit, 'action_asc'))).toBe('ba');
    expect(ids(filterSecurityAudit(audit, 'rule added'))).toBe('b');
  });
});
