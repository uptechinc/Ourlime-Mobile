/**
 * "Sort by" options and filters for the system and content admin screens (page access, testers, game content),
 * matching the website's sortable columns. Each option combines a column and a direction.
 * Built on listSort so text is case-insensitive, numbers natural, and empty values always last.
 */
import { compareDate, compareFlag, compareNumber, compareText, matchesQuery, toMillis, type SortDirection } from './listSort';

export type SortOption<Value extends string> = { value: Value; label: string };
type Comparator<T> = (a: T, b: T, direction: SortDirection) => number;
type SortSpec<T> = { compare: Comparator<T>; direction: SortDirection };
export type DateBounds = { startDate: Date | null; endDate: Date | null };

function sortWith<T, Value extends string>(items: readonly T[], value: Value, specs: { [option in Value]: SortSpec<T> }, tieBreaker: (a: T, b: T) => number): T[] {
  const spec = specs[value];
  return [...items].sort((a, b) => spec.compare(a, b, spec.direction) || tieBreaker(a, b));
}

/** Reads a sort value back from the filter sheet, falling back to the default. */
export function readSystemSortOption<Value extends string>(options: readonly SortOption<Value>[], value: string | undefined, fallback: Value): Value {
  return options.find((option) => option.value === value)?.value ?? fallback;
}

/** True when there are no bounds; otherwise the date (ms, 0 = unknown) must exist and fall inside them. */
function inBounds(millis: number, bounds: DateBounds): boolean {
  if (!bounds.startDate && !bounds.endDate) return true;
  if (!millis) return false;
  if (bounds.startDate && millis < bounds.startDate.getTime()) return false;
  if (bounds.endDate && millis > bounds.endDate.getTime()) return false;
  return true;
}

// ---------------------------------------------------------------- Page access

export type PageAccessSortValue = 'order' | 'name_asc' | 'name_desc' | 'route_asc' | 'status' | 'updated_desc' | 'updated_asc' | 'visible_first';
/** The registry order keeps related pages together, as on the website. */
export const DEFAULT_PAGE_ACCESS_SORT: PageAccessSortValue = 'order';
export const PAGE_ACCESS_SORT_OPTIONS: SortOption<PageAccessSortValue>[] = [
  { value: 'order', label: 'Default order' },
  { value: 'name_asc', label: 'Page A–Z' },
  { value: 'name_desc', label: 'Page Z–A' },
  { value: 'route_asc', label: 'Route A–Z' },
  { value: 'status', label: 'Status' },
  { value: 'updated_desc', label: 'Recently updated' },
  { value: 'updated_asc', label: 'Least recently updated' },
  { value: 'visible_first', label: 'Visible in navigation first' },
];

export type PageAccessNavigationFilter = 'all' | 'visible' | 'hidden';

export type SortablePageAccess = {
  pageName: string;
  route: string;
  description?: string;
  status: string;
  showInNavigation: boolean;
  updatedAt?: unknown;
  order?: number;
};

export function filterPageAccessSettings<T extends SortablePageAccess>(
  settings: readonly T[],
  filters: { query: string; status: string; navigation: PageAccessNavigationFilter; bounds: DateBounds },
): T[] {
  return settings.filter((setting) =>
    matchesQuery(filters.query, setting.pageName, setting.route, setting.description)
    && (filters.status === 'all' || setting.status === filters.status)
    && (filters.navigation === 'all' || (filters.navigation === 'visible') === setting.showInNavigation)
    && inBounds(toMillis(setting.updatedAt), filters.bounds));
}

export function sortPageAccessSettings<T extends SortablePageAccess>(settings: readonly T[], sort: PageAccessSortValue): T[] {
  const byName: Comparator<T> = (a, b, direction) => compareText(a.pageName, b.pageName, direction);
  return sortWith<T, PageAccessSortValue>(settings, sort, {
    order: { compare: (a, b, direction) => compareNumber(a.order, b.order, direction), direction: 'ascending' },
    name_asc: { compare: byName, direction: 'ascending' },
    name_desc: { compare: byName, direction: 'descending' },
    route_asc: { compare: (a, b, direction) => compareText(a.route, b.route, direction), direction: 'ascending' },
    status: { compare: (a, b, direction) => compareText(a.status, b.status, direction), direction: 'ascending' },
    updated_desc: { compare: (a, b, direction) => compareDate(a.updatedAt, b.updatedAt, direction), direction: 'descending' },
    updated_asc: { compare: (a, b, direction) => compareDate(a.updatedAt, b.updatedAt, direction), direction: 'ascending' },
    visible_first: { compare: (a, b, direction) => compareFlag(a.showInNavigation, b.showInNavigation, direction), direction: 'ascending' },
  }, (a, b) => byName(a, b, 'ascending'));
}

export type PageAccessAuditSort = 'newest' | 'oldest';
export const DEFAULT_PAGE_ACCESS_AUDIT_SORT: PageAccessAuditSort = 'newest';
export const PAGE_ACCESS_AUDIT_SORT_OPTIONS: SortOption<PageAccessAuditSort>[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
];

export type SortablePageAccessAudit = { pageName: string; action: string; administratorName: string; previousStatus: string; newStatus: string; createdAtMs: number | null };

export function filterAndSortPageAccessAudit<T extends SortablePageAccessAudit>(entries: readonly T[], options: { query: string; sort: PageAccessAuditSort; bounds: DateBounds }): T[] {
  const matching = entries.filter((entry) =>
    matchesQuery(options.query, entry.pageName, entry.action, entry.administratorName, entry.previousStatus, entry.newStatus)
    && inBounds(entry.createdAtMs ?? 0, options.bounds));
  const direction: SortDirection = options.sort === 'oldest' ? 'ascending' : 'descending';
  return [...matching].sort((a, b) => compareDate(a.createdAtMs, b.createdAtMs, direction) || compareText(a.pageName, b.pageName, 'ascending'));
}

// ---------------------------------------------------------------- Testers

export type TesterSortValue = 'newest' | 'oldest' | 'name_asc' | 'name_desc' | 'email_asc' | 'status';
/** Newest activity first, as the service already returns it and as on the website. */
export const DEFAULT_TESTER_SORT: TesterSortValue = 'newest';
export const TESTER_SORT_OPTIONS: SortOption<TesterSortValue>[] = [
  { value: 'newest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
  { value: 'email_asc', label: 'Email A–Z' },
  { value: 'status', label: 'Status' },
];

export type TesterKindFilter = 'all' | 'application' | 'invitation' | 'tester';
export const TESTER_KIND_OPTIONS: SortOption<TesterKindFilter>[] = [
  { value: 'all', label: 'Any type' },
  { value: 'application', label: 'Applications' },
  { value: 'invitation', label: 'Invitations' },
  { value: 'tester', label: 'Testers' },
];

export type SortableTesterRecord = { kind: 'application' | 'invitation' | 'tester'; name: string; email: string; status: string; source: string; createdAtMs: number };

/**
 * The status tabs match the website: "applications" are pending applications, "registered" are active testers, the
 * rest match the record status.
 */
export function matchesTesterTab(record: SortableTesterRecord, tab: string): boolean {
  if (tab === 'all') return true;
  if (tab === 'applications') return record.kind === 'application' && record.status === 'pending';
  if (tab === 'registered') return record.kind === 'tester' && record.status === 'active';
  return record.status === tab;
}

export function filterTesterRecords<T extends SortableTesterRecord>(
  records: readonly T[],
  filters: { query: string; tab: string; kind: TesterKindFilter; bounds: DateBounds },
): T[] {
  return records.filter((record) =>
    matchesTesterTab(record, filters.tab)
    && (filters.kind === 'all' || record.kind === filters.kind)
    && matchesQuery(filters.query, record.name, record.email, record.status, record.source)
    && inBounds(record.createdAtMs, filters.bounds));
}

export function sortTesterRecords<T extends SortableTesterRecord>(records: readonly T[], sort: TesterSortValue): T[] {
  const byName: Comparator<T> = (a, b, direction) => compareText(a.name || a.email, b.name || b.email, direction);
  return sortWith<T, TesterSortValue>(records, sort, {
    newest: { compare: (a, b, direction) => compareDate(a.createdAtMs, b.createdAtMs, direction), direction: 'descending' },
    oldest: { compare: (a, b, direction) => compareDate(a.createdAtMs, b.createdAtMs, direction), direction: 'ascending' },
    name_asc: { compare: byName, direction: 'ascending' },
    name_desc: { compare: byName, direction: 'descending' },
    email_asc: { compare: (a, b, direction) => compareText(a.email, b.email, direction), direction: 'ascending' },
    status: { compare: (a, b, direction) => compareText(a.status, b.status, direction), direction: 'ascending' },
  }, (a, b) => byName(a, b, 'ascending'));
}

// ---------------------------------------------------------------- Game content

export type LocationSortValue = 'name_asc' | 'name_desc' | 'easiest' | 'hardest';
export const DEFAULT_LOCATION_SORT: LocationSortValue = 'name_asc';
export const LOCATION_SORT_OPTIONS: SortOption<LocationSortValue>[] = [
  { value: 'name_asc', label: 'Name A–Z' },
  { value: 'name_desc', label: 'Name Z–A' },
  { value: 'easiest', label: 'Easiest first' },
  { value: 'hardest', label: 'Hardest first' },
];

export type LocationDifficultyFilter = 'all' | 'easy' | 'medium' | 'hard';
export type LocationPlacementFilter = 'all' | 'inside' | 'outside';
export const LOCATION_PLACEMENT_OPTIONS: SortOption<LocationPlacementFilter>[] = [
  { value: 'all', label: 'Any pin' },
  { value: 'inside', label: 'In Trinidad and Tobago' },
  { value: 'outside', label: 'Outside Trinidad and Tobago' },
];

/** Same bounds as the website (lib/trini-GeoGuesser/coordinateBounds.ts); western longitudes are negative. */
export function isInsideTrinidadAndTobago(latitude: number, longitude: number): boolean {
  return Number.isFinite(latitude) && Number.isFinite(longitude) && latitude >= 9.8 && latitude <= 11.5 && longitude >= -62.2 && longitude <= -60.3;
}

export type SortableLocation = { name: string; info?: string; hint?: string; difficulty: 'easy' | 'medium' | 'hard'; coordinates: { lat: number; lng: number } };
const DIFFICULTY_RANK: { [difficulty in SortableLocation['difficulty']]: number } = { easy: 1, medium: 2, hard: 3 };

export function filterAndSortLocations<T extends SortableLocation>(
  locations: readonly T[],
  options: { query: string; difficulty: LocationDifficultyFilter; placement: LocationPlacementFilter; sort: LocationSortValue },
): T[] {
  const matching = locations.filter((location) => {
    if (!matchesQuery(options.query, location.name, location.info, location.hint)) return false;
    if (options.difficulty !== 'all' && location.difficulty !== options.difficulty) return false;
    if (options.placement === 'all') return true;
    return isInsideTrinidadAndTobago(location.coordinates.lat, location.coordinates.lng) === (options.placement === 'inside');
  });
  const byName: Comparator<T> = (a, b, direction) => compareText(a.name, b.name, direction);
  const byDifficulty: Comparator<T> = (a, b, direction) => compareNumber(DIFFICULTY_RANK[a.difficulty], DIFFICULTY_RANK[b.difficulty], direction);
  return sortWith<T, LocationSortValue>(matching, options.sort, {
    name_asc: { compare: byName, direction: 'ascending' },
    name_desc: { compare: byName, direction: 'descending' },
    easiest: { compare: byDifficulty, direction: 'ascending' },
    hardest: { compare: byDifficulty, direction: 'descending' },
  }, (a, b) => byName(a, b, 'ascending'));
}

export type WordSortValue = 'word_asc' | 'word_desc';
export const DEFAULT_WORD_SORT: WordSortValue = 'word_asc';
export const WORD_SORT_OPTIONS: SortOption<WordSortValue>[] = [
  { value: 'word_asc', label: 'Word A–Z' },
  { value: 'word_desc', label: 'Word Z–A' },
];

export function filterAndSortWords<T extends { word: string; definition: string }>(words: readonly T[], options: { query: string; sort: WordSortValue }): T[] {
  return words
    .filter((entry) => matchesQuery(options.query, entry.word, entry.definition))
    .sort((a, b) => compareText(a.word, b.word, options.sort === 'word_desc' ? 'descending' : 'ascending'));
}
