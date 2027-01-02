import { expect, test } from 'bun:test';
import { restoreItems } from './restoreItems.ts';

const list = (...ids) => ids.map((id) => ({ id, creator: id[0] }));
const byAnn = (item) => item.creator === 'a';
const ids = (items) => items.map(({ id }) => id).join(' ');

test('taken-out items go back between their neighbours', () => {
  expect(ids(restoreItems(list('b1', 'c1'), list('a1', 'a2', 'b1', 'a3', 'c1', 'a4'), byAnn))).toBe('a1 a2 b1 a3 c1 a4');
});

test('newer items stay and nothing is added twice', () => {
  expect(ids(restoreItems(list('b1', 'a2', 'd1'), list('b1', 'a2', 'c1', 'a3'), byAnn))).toBe('b1 a2 a3 d1');
  expect(ids(restoreItems([], list('a1', 'b1'), byAnn))).toBe('a1');
});
