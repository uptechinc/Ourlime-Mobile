import { expect, test } from 'bun:test';
import { sortLearningOrganizations } from './adminLearningOrganizationSort';

const organizations = [
	{ name: 'Beta', status: 'active', verified: false, courseCount: 2, createdAt: '2026-01-02T00:00:00.000Z' },
	{ name: 'alpha', status: 'suspended', verified: true, courseCount: 2, createdAt: '2026-03-02T00:00:00.000Z' },
	{ name: 'Gamma', status: 'active', verified: true, courseCount: 9, createdAt: null },
];
const names = (sort) => sortLearningOrganizations(organizations, sort).map((organization) => organization.name);

test('sorts by name, courses and date, with an unknown date last', () => {
	expect(names('name_asc')).toEqual(['alpha', 'Beta', 'Gamma']);
	expect(names('courses_desc')).toEqual(['Gamma', 'alpha', 'Beta']);
	expect(names('created_desc')).toEqual(['alpha', 'Beta', 'Gamma']);
	expect(names('created_asc')).toEqual(['Beta', 'alpha', 'Gamma']);
});

test('sorts by verification and status', () => {
	expect(names('verified_first')).toEqual(['alpha', 'Gamma', 'Beta']);
	expect(names('unverified_first')).toEqual(['Beta', 'alpha', 'Gamma']);
	expect(names('suspended_first')).toEqual(['alpha', 'Beta', 'Gamma']);
});
