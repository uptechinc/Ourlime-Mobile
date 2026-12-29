import { expect, test } from 'bun:test';
const { projectInviteTargetRules: rules } = await import('./ProjectInviteTargetRules');
const read = (text, submitted) => { const { targets, rest } = rules.read(text, submitted); return [targets.map((entry) => entry.target), rest]; };

test('a name stays a search until it is sent', () => {
  expect(read('ana')).toEqual([[], 'ana']);
  expect(read('Ana Lopez ')).toEqual([[], 'Ana Lopez ']);
  expect(read('ana', true)).toEqual([['@ana'], '']);
  expect(read('Ana Lopez', true)).toEqual([[], 'Ana Lopez']);
});
test('an email or @username is taken once it is finished', () => {
  expect(read('ana@example.com')).toEqual([[], 'ana@example.com']);
  expect(read('Ana@Example.com ')).toEqual([['ana@example.com'], '']);
  expect(read('@Ana.L,')).toEqual([['@Ana.L'], '']);
  expect(read('ana@example.com', true)).toEqual([['ana@example.com'], '']);
  expect(read('ana@', true)).toEqual([[], 'ana@']);
});
test('a pasted list gives everyone once', () => {
  expect(read('Ana <ana@example.com>, "Bo" <bo@example.com>;ANA@example.com\n@cy ')).toEqual([['ana@example.com', 'bo@example.com', '@cy'], '']);
  expect(read('@ana @bo c')).toEqual([['@ana', '@bo'], 'c']);
});
test('adding someone twice keeps one, and case does not matter', () => {
  const one = rules.read('@Ana ').targets;
  expect(rules.add(one, rules.read('@ana @bo ').targets).map((entry) => entry.target)).toEqual(['@Ana', '@bo']);
  expect(rules.sameTarget('ANA@example.com', 'ana@example.com')).toBe(true);
});
