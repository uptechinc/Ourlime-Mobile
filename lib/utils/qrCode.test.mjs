import { describe, expect, test } from 'bun:test';
import { makeQrCode } from './qrCode';

const draw = (code) => code.map((line) => line.map((isDark) => (isDark ? '#' : '.')).join(''));

describe('makeQrCode', () => {
  test('draws the code other makers draw', () => {
    // Compared once with the "qrcode" package for every length from 1 to 213.
    expect(draw(makeQrCode('Hi'))).toEqual([
      '#######..##...#######', '#.....#.#.#...#.....#', '#.###.#...#.#.#.###.#', '#.###.#..#.##.#.###.#', '#.###.#.#..##.#.###.#', '#.....#....#..#.....#', '#######.#.#.#.#######',
      '..........#..........', '#.#.#.#.....#...#..#.', '.#..#..##..#.#.#.####', '.#.#######.#.###.####', '.....#.#######.###.#.', '####..#.##.#.###..#..', '........###...#...##.',
      '#######..#..#...#..##', '#.....#..##...#...###', '#.###.#.#.#.#.#.#.#.#', '#.###.#..###.#.#.#.#.', '#.###.#.#.##.###.##.#', '#.....#..#####.###.#.', '#######.#..#.###.####',
    ]);
  });

  test('grows with the text, and gives up when it is too long', () => {
    expect(makeQrCode('Hi').length).toBe(21);
    expect(makeQrCode('a'.repeat(84)).length).toBe(37);
    expect(makeQrCode('a'.repeat(213)).length).toBe(57);
    expect(makeQrCode('a'.repeat(214))).toBeNull();
  });
});
