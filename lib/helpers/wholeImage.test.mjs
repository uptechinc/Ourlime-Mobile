import { describe, expect, test } from 'bun:test';
const { getWholeImageHeight } = await import('./responsiveLayout.ts');

describe('getWholeImageHeight', () => {
  test('a picture keeps its own shape at full width', () => {
    expect(getWholeImageHeight(400, 850, 1)).toBe(400);
    expect(getWholeImageHeight(400, 850, 16 / 9)).toBe(225);
  });

  test('a very tall picture stops at most of the window, and is fitted inside', () => {
    expect(getWholeImageHeight(400, 850, 0.4)).toBe(595);
    expect(getWholeImageHeight(700, 1366, 0.4)).toBe(760);
  });

  test('a short (landscape) window still gives a readable picture', () => {
    expect(getWholeImageHeight(700, 390, 0.5)).toBe(330);
  });

  test('a panorama and an unknown shape get a usable height', () => {
    expect(getWholeImageHeight(400, 850, 10)).toBe(120);
    expect(getWholeImageHeight(400, 850, 0)).toBe(330);
  });
});
