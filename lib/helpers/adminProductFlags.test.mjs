import { expect, test } from 'bun:test';
import { detectProhibitedKeywords } from './adminProductFlags';

test('flags words that start with a prohibited keyword, in any case', () => {
	expect(detectProhibitedKeywords('FAKE designer bag and Guns')).toEqual(['gun', 'fake']);
});

test('does not flag a keyword inside another word', () => {
	expect(detectProhibitedKeywords('Begun last year, a firecracker of a lamp')).toEqual([]);
	expect(detectProhibitedKeywords('')).toEqual([]);
});
