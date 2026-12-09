import { describe, expect, test } from 'bun:test';
const { compareDate, compareFlag, compareNumber, compareText, matchesQuery, sortList, toMillis } = await import('./listSort.ts');

const rows = [
  { id: 'b', name: 'banana', count: 2, at: '2025-02-01T00:00:00Z', on: false },
  { id: 'a', name: 'Apple', count: 10, at: { seconds: 1704067200 }, on: true },
  { id: 'x', name: '', count: null, at: null, on: false },
  { id: 'c', name: 'cherry', count: 2, at: 1767225600000, on: true },
];
const ids = (list) => list.map((row) => row.id).join('');
const comparators = {
  name: (a, b, d) => compareText(a.name, b.name, d),
  count: (a, b, d) => compareNumber(a.count, b.count, d),
  at: (a, b, d) => compareDate(a.at, b.at, d),
  on: (a, b, d) => compareFlag(a.on, b.on, d),
};
const byName = (a, b) => compareText(a.name, b.name, 'ascending');

describe('listSort', () => {
  test('text is case-insensitive with blanks last both ways', () => {
    expect(ids(sortList(rows, { column: 'name', direction: 'ascending' }, comparators))).toBe('abcx');
    expect(ids(sortList(rows, { column: 'name', direction: 'descending' }, comparators))).toBe('cbax');
  });
  test('numbers: natural order, ties by name, missing last', () => {
    expect(ids(sortList(rows, { column: 'count', direction: 'ascending' }, comparators, byName))).toBe('bcax');
    expect(ids(sortList(rows, { column: 'count', direction: 'descending' }, comparators, byName))).toBe('abcx');
  });
  test('dates from Timestamp-like, ISO and epoch values; missing last', () => {
    expect(ids(sortList(rows, { column: 'at', direction: 'ascending' }, comparators))).toBe('abcx');
    expect(ids(sortList(rows, { column: 'at', direction: 'descending' }, comparators))).toBe('cbax');
  });
  test('flags: on first when ascending', () => {
    expect(ids(sortList(rows, { column: 'on', direction: 'ascending' }, comparators, byName))).toBe('acbx');
  });
  test('toMillis handles seconds and epoch seconds', () => {
    expect(toMillis({ seconds: 10 })).toBe(10000);
    expect(toMillis(1700000000)).toBe(1700000000000);
    expect(toMillis('nope')).toBe(0);
  });
  test('matchesQuery is case-insensitive and empty matches all', () => {
    expect(matchesQuery('APP', 'apple', null)).toBe(true);
    expect(matchesQuery('', 'x')).toBe(true);
    expect(matchesQuery('zz', 'apple', 'pear')).toBe(false);
  });
});
