import { expect, test } from 'bun:test';
import { COVER_GRADIENTS, readGradientColors } from './coverGradients.ts';

test('every cover gradient has its own id and two readable colours', () => {
  expect(new Set(COVER_GRADIENTS.map((option) => option.id)).size).toBe(12);
  for (const { gradient } of COVER_GRADIENTS) expect(gradient).toContain(readGradientColors(gradient)[1]);
  expect(readGradientColors('linear-gradient(135deg, #667eea 0%, #764ba2 100%)')).toEqual(['#667eea', '#764ba2']);
});

test('a missing or unreadable gradient uses the default colours', () => {
  expect(readGradientColors(null)).toHaveLength(3);
  expect(readGradientColors('red')).toHaveLength(3);
});
