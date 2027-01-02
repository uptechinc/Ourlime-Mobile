import { expect, test } from 'bun:test';

const { getCourseColumns, getTableCellWidth } = await import('./responsiveLayout.ts');
const { htmlToPlainText } = await import('../utils/htmlUtils.ts');

test('course cards: one column on phones, two and three on tablets', () => {
  expect([360, 599, 600, 899, 900, 1024].map(getCourseColumns)).toEqual([1, 1, 2, 2, 3, 3]);
});

test('lesson tables fill the width, and scroll when the columns need more', () => {
  expect(getTableCellWidth(800, 2)).toBe(400);
  expect(getTableCellWidth(360, 4)).toBe(170);
});

test('lesson HTML as plain text keeps the words and the lines apart', () => {
  const text = htmlToPlainText('<h2>Title</h2><p>One &amp; two</p><ul><li>First</li><li>Second</li></ul>');
  for (const part of ['Title', 'One & two', 'First', 'Second']) expect(text).toContain(part);
  expect(text.split('\n').filter(Boolean).length).toBe(4);
});
