import { describe, expect, test } from 'bun:test';

const {
  adminCommunityCategoryOptions, filterAdminCategories, filterAdminCommunities, isWithinDateBounds, readAdminSortOption,
  sortAdminCategories, sortAdminCommunities, ADMIN_COMMUNITY_SORT_OPTIONS, DEFAULT_ADMIN_COMMUNITY_SORT,
} = await import('./adminCommunitySort.ts');

const JAN = Date.parse('2026-01-01T00:00:00Z');
const MAR = Date.parse('2026-03-01T00:00:00Z');
const communities = [
  { id: 'b', title: 'bakers', memberCount: 3, createdAtMs: MAR, category: 'Lifestyle' },
  { id: 'a', title: 'Anglers', memberCount: 40, createdAtMs: JAN, category: 'sports' },
  { id: 'c', title: 'Coders', memberCount: 12, createdAtMs: 0, category: 'Sports' },
];
const ids = (list) => list.map((item) => item.id).join('');

describe('communities', () => {
  test('default is name A–Z, ignoring case', () => {
    expect(DEFAULT_ADMIN_COMMUNITY_SORT).toBe('name_asc');
    expect(ids(sortAdminCommunities(communities, 'name_asc'))).toBe('abc');
    expect(ids(sortAdminCommunities(communities, 'name_desc'))).toBe('cba');
  });
  test('members both ways', () => {
    expect(ids(sortAdminCommunities(communities, 'members_desc'))).toBe('acb');
    expect(ids(sortAdminCommunities(communities, 'members_asc'))).toBe('bca');
  });
  test('newest and oldest; undated last both ways', () => {
    expect(ids(sortAdminCommunities(communities, 'newest'))).toBe('bac');
    expect(ids(sortAdminCommunities(communities, 'oldest'))).toBe('abc');
  });
  test('category A–Z with name tie-break', () => {
    expect(ids(sortAdminCommunities(communities, 'category_asc'))).toBe('bac');
  });
  test('category filter is case-insensitive; date bounds drop undated', () => {
    expect(ids(filterAdminCommunities(communities, { category: 'SPORTS', bounds: { startDate: null, endDate: null } }))).toBe('ac');
    expect(ids(filterAdminCommunities(communities, { category: 'all', bounds: { startDate: new Date('2026-02-01T00:00:00Z'), endDate: null } }))).toBe('b');
  });
  test('category options are distinct and A–Z', () => {
    expect(adminCommunityCategoryOptions(communities).map((option) => option.value)).toEqual(['Lifestyle', 'sports']);
  });
  test('readAdminSortOption falls back for unknown values', () => {
    expect(readAdminSortOption(ADMIN_COMMUNITY_SORT_OPTIONS, 'newest', 'name_asc')).toBe('newest');
    expect(readAdminSortOption(ADMIN_COMMUNITY_SORT_OPTIONS, 'bogus', 'name_asc')).toBe('name_asc');
    expect(readAdminSortOption(ADMIN_COMMUNITY_SORT_OPTIONS, undefined, 'name_asc')).toBe('name_asc');
  });
  test('isWithinDateBounds', () => {
    expect(isWithinDateBounds(0, { startDate: null, endDate: null })).toBe(true);
    expect(isWithinDateBounds(0, { startDate: new Date(JAN), endDate: null })).toBe(false);
    expect(isWithinDateBounds(MAR, { startDate: new Date(JAN), endDate: new Date(JAN + 1000) })).toBe(false);
  });
});

describe('categories', () => {
  const categories = [
    { id: 'x', name: 'technology', description: 'Gadgets', createdAtMs: MAR },
    { id: 'y', name: 'Arts', description: '', createdAtMs: JAN },
    { id: 'z', name: 'music', description: '', createdAtMs: 0 },
  ];
  test('name both ways, newest/oldest with undated last', () => {
    expect(ids(sortAdminCategories(categories, 'name_asc'))).toBe('yzx');
    expect(ids(sortAdminCategories(categories, 'name_desc'))).toBe('xzy');
    expect(ids(sortAdminCategories(categories, 'newest'))).toBe('xyz');
    expect(ids(sortAdminCategories(categories, 'oldest'))).toBe('yxz');
  });
  test('search covers name and description; date bounds', () => {
    expect(ids(filterAdminCategories(categories, { query: 'gadget', bounds: { startDate: null, endDate: null } }))).toBe('x');
    expect(ids(filterAdminCategories(categories, { query: '', bounds: { startDate: new Date('2026-02-01T00:00:00Z'), endDate: null } }))).toBe('x');
  });
});
