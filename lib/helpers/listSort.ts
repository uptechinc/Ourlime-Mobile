// Same as the website (lib/admin/listSort.ts); keep the two in step.
/**
 * Shared sorting helpers for admin lists and tables. Every admin page builds its own column comparators from these so
 * sorting behaves the same everywhere: case-insensitive text, numbers in natural order, empty values always last
 * (whatever the direction), and a stable tie-breaker.
 */
export type SortDirection = 'ascending' | 'descending';
export type ListSort<Column extends string> = { column: Column; direction: SortDirection };

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

/** Milliseconds for a Firestore Timestamp, Date, ISO string, epoch number or {seconds}; 0 when missing or invalid. */
export function toMillis(value: unknown): number {
  if (value instanceof Date) return value.getTime() || 0;
  if (typeof value === 'number') return Number.isFinite(value) ? (value < 1e12 ? value * 1000 : value) : 0;
  if (typeof value === 'string') return new Date(value).getTime() || 0;
  if (value && typeof value === 'object') {
    const record = value as { toMillis?: () => number; seconds?: unknown; _seconds?: unknown };
    if (typeof record.toMillis === 'function') return record.toMillis() || 0;
    const seconds = typeof record.seconds === 'number' ? record.seconds : typeof record._seconds === 'number' ? record._seconds : null;
    if (seconds !== null) return seconds * 1000;
  }
  return 0;
}

/** Text compare; empty strings sort last in both directions. */
export function compareText(a: string | null | undefined, b: string | null | undefined, direction: SortDirection): number {
  const left = (a ?? '').trim();
  const right = (b ?? '').trim();
  if (!left && !right) return 0;
  if (!left) return 1;
  if (!right) return -1;
  return (direction === 'ascending' ? 1 : -1) * collator.compare(left, right);
}

/** Number compare; null, undefined and NaN sort last in both directions. */
export function compareNumber(a: number | null | undefined, b: number | null | undefined, direction: SortDirection): number {
  const leftMissing = a === null || a === undefined || Number.isNaN(a);
  const rightMissing = b === null || b === undefined || Number.isNaN(b);
  if (leftMissing && rightMissing) return 0;
  if (leftMissing) return 1;
  if (rightMissing) return -1;
  return (direction === 'ascending' ? 1 : -1) * ((a as number) - (b as number));
}

/** Date compare on anything toMillis understands; missing dates sort last in both directions. */
export function compareDate(a: unknown, b: unknown, direction: SortDirection): number {
  const left = toMillis(a);
  const right = toMillis(b);
  return compareNumber(left || null, right || null, direction);
}

/** Booleans: true first when ascending, false first when descending. */
export function compareFlag(a: boolean | null | undefined, b: boolean | null | undefined, direction: SortDirection): number {
  if (Boolean(a) === Boolean(b)) return 0;
  return (direction === 'ascending' ? -1 : 1) * (a ? 1 : -1);
}

/**
 * Sorts a copy with per-column comparators; ties fall back to `tieBreaker` (usually name or title A to Z).
 * comparators[column](a, b, direction) must return a number.
 */
export function sortList<T, Column extends string>(
  items: readonly T[],
  sort: ListSort<Column>,
  comparators: Record<Column, (a: T, b: T, direction: SortDirection) => number>,
  tieBreaker?: (a: T, b: T) => number,
): T[] {
  const compare = comparators[sort.column];
  return [...items].sort((a, b) => compare(a, b, sort.direction) || (tieBreaker ? tieBreaker(a, b) : 0));
}

/** Case-insensitive "contains" match of a query against several fields; an empty query matches everything. */
export function matchesQuery(query: string, ...fields: (string | null | undefined)[]): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return fields.some((field) => (field ?? '').toLowerCase().includes(needle));
}
