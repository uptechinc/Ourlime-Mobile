import { describe, expect, test } from 'bun:test';

const {
  filterPageAccessSettings,
  sortPageAccessSettings,
  filterAndSortPageAccessAudit,
  filterTesterRecords,
  sortTesterRecords,
  filterAndSortLocations,
  filterAndSortWords,
  readSystemSortOption,
  PAGE_ACCESS_SORT_OPTIONS,
} = await import('./adminSystemToolsSort.ts');

const ids = (list) => list.map((item) => item.id).join('');
const noBounds = { startDate: null, endDate: null };

describe('page access', () => {
  const settings = [
    { id: 'c', pageName: 'Courses', route: '/courses', status: 'enabled', showInNavigation: true, updatedAt: '2026-03-01T00:00:00Z', order: 2 },
    { id: 'a', pageName: 'about', route: '/about', status: 'disabled', showInNavigation: false, updatedAt: null, order: 0, description: 'Who we are' },
    { id: 'j', pageName: 'Jobs', route: '/jobs', status: 'maintenance', showInNavigation: true, updatedAt: { seconds: 1767225600 }, order: 1 },
  ];
  test('default order, name, recently updated (never-updated last)', () => {
    expect(ids(sortPageAccessSettings(settings, 'order'))).toBe('ajc');
    expect(ids(sortPageAccessSettings(settings, 'name_desc'))).toBe('jca');
    expect(ids(sortPageAccessSettings(settings, 'updated_desc'))).toBe('cja');
    expect(ids(sortPageAccessSettings(settings, 'updated_asc'))).toBe('jca');
    expect(ids(sortPageAccessSettings(settings, 'visible_first'))).toBe('cja');
  });
  test('search, status, navigation and date filters', () => {
    const base = { query: '', status: 'all', navigation: 'all', bounds: noBounds };
    expect(ids(filterPageAccessSettings(settings, { ...base, query: 'who we' }))).toBe('a');
    expect(ids(filterPageAccessSettings(settings, { ...base, status: 'maintenance' }))).toBe('j');
    expect(ids(filterPageAccessSettings(settings, { ...base, navigation: 'hidden' }))).toBe('a');
    expect(ids(filterPageAccessSettings(settings, { ...base, bounds: { startDate: new Date('2026-02-01T00:00:00Z'), endDate: null } }))).toBe('c');
  });
  test('reading an unknown sort falls back to the default', () => {
    expect(readSystemSortOption(PAGE_ACCESS_SORT_OPTIONS, 'nope', 'order')).toBe('order');
    expect(readSystemSortOption(PAGE_ACCESS_SORT_OPTIONS, 'route_asc', 'order')).toBe('route_asc');
  });
  test('activity log: newest/oldest, search by admin', () => {
    const logs = [
      { id: '1', pageName: 'Jobs', action: 'PAGE_ENABLED', administratorName: 'Aaron', previousStatus: 'disabled', newStatus: 'enabled', createdAtMs: 200 },
      { id: '2', pageName: 'About', action: 'PAGE_DISABLED', administratorName: 'Ben', previousStatus: 'enabled', newStatus: 'disabled', createdAtMs: 300 },
      { id: '3', pageName: 'Courses', action: 'PAGE_ENABLED', administratorName: 'Aaron', previousStatus: 'x', newStatus: 'y', createdAtMs: null },
    ];
    expect(ids(filterAndSortPageAccessAudit(logs, { query: '', sort: 'newest', bounds: noBounds }))).toBe('213');
    expect(ids(filterAndSortPageAccessAudit(logs, { query: '', sort: 'oldest', bounds: noBounds }))).toBe('123');
    expect(ids(filterAndSortPageAccessAudit(logs, { query: 'ben', sort: 'newest', bounds: noBounds }))).toBe('2');
  });
});

describe('testers', () => {
  const records = [
    { id: 'p', kind: 'application', name: 'Zed', email: 'z@x.com', status: 'pending', source: 'Direct', createdAtMs: 100 },
    { id: 'r', kind: 'application', name: 'amy', email: 'a@x.com', status: 'rejected', source: 'Direct', createdAtMs: 300 },
    { id: 'i', kind: 'invitation', name: '', email: 'm@x.com', status: 'invited', source: 'single_use', createdAtMs: 200 },
    { id: 't', kind: 'tester', name: 'Moe', email: 'moe@x.com', status: 'active', source: 'Beta', createdAtMs: 0 },
  ];
  const base = { query: '', tab: 'all', kind: 'all', bounds: noBounds };
  test('applications tab holds pending applications only, as on the website', () => {
    expect(ids(filterTesterRecords(records, { ...base, tab: 'applications' }))).toBe('p');
    expect(ids(filterTesterRecords(records, { ...base, tab: 'rejected' }))).toBe('r');
    expect(ids(filterTesterRecords(records, { ...base, tab: 'registered' }))).toBe('t');
  });
  test('type filter, search and date range', () => {
    expect(ids(filterTesterRecords(records, { ...base, kind: 'invitation' }))).toBe('i');
    expect(ids(filterTesterRecords(records, { ...base, query: 'BETA' }))).toBe('t');
    expect(ids(filterTesterRecords(records, { ...base, bounds: { startDate: new Date(150), endDate: null } }))).toBe('ri');
  });
  test('sorts: newest (undated last), name falls back to email', () => {
    expect(ids(sortTesterRecords(records, 'newest'))).toBe('ript');
    expect(ids(sortTesterRecords(records, 'oldest'))).toBe('pirt');
    expect(ids(sortTesterRecords(records, 'name_asc'))).toBe('ritp');
  });
});

describe('game content', () => {
  const locations = [
    { id: 'p', name: 'Pitch Lake', info: 'Asphalt', difficulty: 'hard', coordinates: { lat: 10.23, lng: -61.63 } },
    { id: 'm', name: 'maracas bay', info: 'Beach', hint: 'bake and shark', difficulty: 'easy', coordinates: { lat: 10.76, lng: -61.43 } },
    { id: 'w', name: 'Wrong pin', info: '', difficulty: 'medium', coordinates: { lat: 10.5, lng: 61.3 } },
  ];
  const base = { query: '', difficulty: 'all', placement: 'all', sort: 'name_asc' };
  test('sorts', () => {
    expect(ids(filterAndSortLocations(locations, base))).toBe('mpw');
    expect(ids(filterAndSortLocations(locations, { ...base, sort: 'name_desc' }))).toBe('wpm');
    expect(ids(filterAndSortLocations(locations, { ...base, sort: 'easiest' }))).toBe('mwp');
    expect(ids(filterAndSortLocations(locations, { ...base, sort: 'hardest' }))).toBe('pwm');
  });
  test('filters', () => {
    expect(ids(filterAndSortLocations(locations, { ...base, query: 'shark' }))).toBe('m');
    expect(ids(filterAndSortLocations(locations, { ...base, difficulty: 'medium' }))).toBe('w');
    expect(ids(filterAndSortLocations(locations, { ...base, placement: 'outside' }))).toBe('w');
  });
  test('words', () => {
    const words = [{ id: 'l', word: 'LIMES', definition: 'Hangs' }, { id: 'd', word: 'DOUBL', definition: 'Street food' }];
    expect(ids(filterAndSortWords(words, { query: '', sort: 'word_asc' }))).toBe('dl');
    expect(ids(filterAndSortWords(words, { query: '', sort: 'word_desc' }))).toBe('ld');
    expect(ids(filterAndSortWords(words, { query: 'street', sort: 'word_asc' }))).toBe('d');
  });
});
