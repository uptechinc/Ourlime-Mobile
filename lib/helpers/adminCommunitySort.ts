/**
 * "Sort by" options and filters for the community admin screens (Communities and the Marketplace / Community
 * Categories lists), matching the website's sortable columns. Each option combines a column and a direction.
 * Built on listSort so text is case-insensitive, numbers natural, and empty values always last.
 */
import { compareDate, compareNumber, compareText, matchesQuery, type SortDirection } from './listSort';

export type AdminSortOption<Value extends string> = { value: Value; label: string };
type Comparator<T> = (a: T, b: T, direction: SortDirection) => number;

/** Reads a sort value back from the filter sheet, falling back to the default. */
export function readAdminSortOption<Value extends string>(options: readonly AdminSortOption<Value>[], value: string | undefined, fallback: Value): Value {
  return options.find((option) => option.value === value)?.value ?? fallback;
}

/** True when there are no bounds; otherwise the date (ms, 0 = unknown) must exist and fall inside them. */
export function isWithinDateBounds(millis: number, bounds: { startDate: Date | null; endDate: Date | null }): boolean {
  if (!bounds.startDate && !bounds.endDate) return true;
  if (!millis) return false;
  if (bounds.startDate && millis < bounds.startDate.getTime()) return false;
  if (bounds.endDate && millis > bounds.endDate.getTime()) return false;
  return true;
}

function sortBy<T>(items: readonly T[], compare: Comparator<T>, direction: SortDirection, tieBreaker: (a: T, b: T) => number): T[] {
  return [...items].sort((a, b) => compare(a, b, direction) || tieBreaker(a, b));
}

// ── Communities ──────────────────────────────────────────────────────────────────────────────────────────────────────

export type AdminCommunitySort = 'name_asc' | 'name_desc' | 'members_desc' | 'members_asc' | 'newest' | 'oldest' | 'category_asc';
/** A directory: name A–Z, like the website. */
export const DEFAULT_ADMIN_COMMUNITY_SORT: AdminCommunitySort = 'name_asc';
export const ADMIN_COMMUNITY_SORT_OPTIONS: AdminSortOption<AdminCommunitySort>[] = [
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
  { value: 'members_desc', label: 'Most members' },
  { value: 'members_asc', label: 'Fewest members' },
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'category_asc', label: 'Category A–Z' },
];

export type SortableAdminCommunity = { title: string; memberCount: number; createdAtMs: number; category: string };

export function sortAdminCommunities<T extends SortableAdminCommunity>(communities: readonly T[], sort: AdminCommunitySort): T[] {
  const byName = (a: T, b: T) => compareText(a.title, b.title, 'ascending');
  switch (sort) {
    case 'name_desc': return sortBy(communities, (a, b, direction) => compareText(a.title, b.title, direction), 'descending', byName);
    case 'members_desc': return sortBy(communities, (a, b, direction) => compareNumber(a.memberCount, b.memberCount, direction), 'descending', byName);
    case 'members_asc': return sortBy(communities, (a, b, direction) => compareNumber(a.memberCount, b.memberCount, direction), 'ascending', byName);
    case 'newest': return sortBy(communities, (a, b, direction) => compareDate(a.createdAtMs, b.createdAtMs, direction), 'descending', byName);
    case 'oldest': return sortBy(communities, (a, b, direction) => compareDate(a.createdAtMs, b.createdAtMs, direction), 'ascending', byName);
    case 'category_asc': return sortBy(communities, (a, b, direction) => compareText(a.category, b.category, direction), 'ascending', byName);
    case 'name_asc':
    default: return sortBy(communities, (a, b, direction) => compareText(a.title, b.title, direction), 'ascending', byName);
  }
}

/** Distinct categories of the loaded communities, A–Z, for the Category filter. */
export function adminCommunityCategoryOptions(communities: readonly { category: string }[]): AdminSortOption<string>[] {
  const byKey = new Map<string, string>();
  communities.forEach((community) => {
    const name = community.category.trim();
    if (name && !byKey.has(name.toLowerCase())) byKey.set(name.toLowerCase(), name);
  });
  return [...byKey.values()].sort((a, b) => compareText(a, b, 'ascending')).map((name) => ({ value: name, label: name }));
}

/** Category ('all' for every category, case-insensitive) and created-date bounds. */
export function filterAdminCommunities<T extends SortableAdminCommunity>(
  communities: readonly T[],
  filters: { category: string; bounds: { startDate: Date | null; endDate: Date | null } },
): T[] {
  return communities.filter((community) =>
    (filters.category === 'all' || community.category.trim().toLowerCase() === filters.category.trim().toLowerCase())
    && isWithinDateBounds(community.createdAtMs, filters.bounds));
}

// ── Categories ───────────────────────────────────────────────────────────────────────────────────────────────────────

export type AdminCategorySort = 'name_asc' | 'name_desc' | 'newest' | 'oldest';
/** Categories have no admin-set display order, so name A–Z. */
export const DEFAULT_ADMIN_CATEGORY_SORT: AdminCategorySort = 'name_asc';
export const ADMIN_CATEGORY_SORT_OPTIONS: AdminSortOption<AdminCategorySort>[] = [
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
];

export type SortableAdminCategory = { name: string; description: string; createdAtMs: number };

export function sortAdminCategories<T extends SortableAdminCategory>(categories: readonly T[], sort: AdminCategorySort): T[] {
  const byName = (a: T, b: T) => compareText(a.name, b.name, 'ascending');
  switch (sort) {
    case 'name_desc': return sortBy(categories, (a, b, direction) => compareText(a.name, b.name, direction), 'descending', byName);
    case 'newest': return sortBy(categories, (a, b, direction) => compareDate(a.createdAtMs, b.createdAtMs, direction), 'descending', byName);
    case 'oldest': return sortBy(categories, (a, b, direction) => compareDate(a.createdAtMs, b.createdAtMs, direction), 'ascending', byName);
    case 'name_asc':
    default: return sortBy(categories, (a, b, direction) => compareText(a.name, b.name, direction), 'ascending', byName);
  }
}

export function filterAdminCategories<T extends SortableAdminCategory>(
  categories: readonly T[],
  filters: { query: string; bounds: { startDate: Date | null; endDate: Date | null } },
): T[] {
  return categories.filter((category) => matchesQuery(filters.query, category.name, category.description) && isWithinDateBounds(category.createdAtMs, filters.bounds));
}
