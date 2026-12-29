import { expect, test } from 'bun:test';
const { DEFAULT_PROJECT_FILTERS: base, PROJECT_ROLE_FILTERS, projectDirectoryRules: rules } = await import('./ProjectDirectoryRules');
const { PROJECT_ROLE_IDS } = await import('./ProjectPermissionMatrix');

const project = (id, extra = {}) => ({ id, name: id, description: '', tags: [], status: 'active', role: 'member', progress: 0, updatedAt: new Date(2026, 0, 1), ...extra });
const list = (projects, filters, focused) => rules.list(projects, { ...base, ...filters }, focused).map((entry) => entry.id);

test('open projects show first by recent activity, the one a notice was about on top', () => {
  const projects = [project('old'), project('new', { updatedAt: '2026-05-01T00:00:00.000Z' }), project('draft', { status: 'draft' }), project('past', { status: 'archived' })];
  expect(list(projects, {})).toEqual(['new', 'old', 'draft']);
  expect(list(projects, {}, 'draft')).toEqual(['draft', 'new', 'old']);
  expect(list(projects, { status: 'archived' })).toEqual(['past']);
});
test('every role can be filtered', () => {
  expect(PROJECT_ROLE_FILTERS.map((entry) => entry.value)).toEqual(['all', ...PROJECT_ROLE_IDS]);
  expect(list([project('a', { role: 'contributor' }), project('b')], { role: 'contributor' })).toEqual(['a']);
});
test('search reads names, descriptions and tags; sorting goes both ways', () => {
  const projects = [project('a', { tags: ['Garden'], progress: 10 }), project('b', { description: 'the garden wall', progress: 80 }), project('c')];
  expect(list(projects, { search: ' garden ', sort: 'progress-desc' })).toEqual(['b', 'a']);
  expect(list(projects, { search: 'garden', sort: 'progress-asc' })).toEqual(['a', 'b']);
});
