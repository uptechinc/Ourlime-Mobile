import type { LearningOrganization } from '@/lib/types/learningCollaboration';
import { compareDate, compareFlag, compareNumber, compareText } from './listSort';

/** "Sort by" of the admin Learning organizations list, with the website's columns (lib/admin/learningOrganizationSort.ts). */
export type LearningOrganizationSort = 'name_asc' | 'name_desc' | 'courses_desc' | 'courses_asc' | 'created_desc' | 'created_asc' | 'verified_first' | 'unverified_first' | 'active_first' | 'suspended_first';
export const DEFAULT_LEARNING_ORGANIZATION_SORT: LearningOrganizationSort = 'name_asc';
export const LEARNING_ORGANIZATION_SORT_OPTIONS: { value: LearningOrganizationSort; label: string }[] = [
	{ value: 'name_asc', label: 'Name A–Z' },
	{ value: 'name_desc', label: 'Name Z–A' },
	{ value: 'courses_desc', label: 'Most courses' },
	{ value: 'courses_asc', label: 'Fewest courses' },
	{ value: 'created_desc', label: 'Newest' },
	{ value: 'created_asc', label: 'Oldest' },
	{ value: 'verified_first', label: 'Verified first' },
	{ value: 'unverified_first', label: 'Not verified first' },
	{ value: 'active_first', label: 'Active first' },
	{ value: 'suspended_first', label: 'Suspended first' },
];

type SortableOrganization = Pick<LearningOrganization, 'name' | 'status' | 'verified' | 'courseCount' | 'createdAt'>;
type Comparator = (a: SortableOrganization, b: SortableOrganization) => number;

const COMPARATORS: { readonly [sort in LearningOrganizationSort]: Comparator } = {
	name_asc: (a, b) => compareText(a.name, b.name, 'ascending'),
	name_desc: (a, b) => compareText(a.name, b.name, 'descending'),
	courses_desc: (a, b) => compareNumber(a.courseCount, b.courseCount, 'descending'),
	courses_asc: (a, b) => compareNumber(a.courseCount, b.courseCount, 'ascending'),
	created_desc: (a, b) => compareDate(a.createdAt, b.createdAt, 'descending'),
	created_asc: (a, b) => compareDate(a.createdAt, b.createdAt, 'ascending'),
	verified_first: (a, b) => compareFlag(a.verified, b.verified, 'ascending'),
	unverified_first: (a, b) => compareFlag(a.verified, b.verified, 'descending'),
	active_first: (a, b) => compareFlag(a.status !== 'suspended', b.status !== 'suspended', 'ascending'),
	suspended_first: (a, b) => compareFlag(a.status !== 'suspended', b.status !== 'suspended', 'descending'),
};

/** Equal organizations stay in name order. */
export function sortLearningOrganizations<T extends SortableOrganization>(organizations: readonly T[], sort: LearningOrganizationSort): T[] {
	return [...organizations].sort((a, b) => COMPARATORS[sort](a, b) || COMPARATORS.name_asc(a, b));
}
