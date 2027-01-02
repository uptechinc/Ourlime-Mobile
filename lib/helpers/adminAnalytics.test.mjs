import { describe, expect, test } from 'bun:test';

const { buildTopRoutes, buildTrend, getGranularity } = await import('./adminAnalytics.ts');
const day = (date, hour = 0) => new Date(2027, 0, date, hour);

describe('adminAnalytics', () => {
  test('the step grows with the range', () => {
    expect(getGranularity({ start: day(1), end: day(2) })).toBe('hour');
    expect(getGranularity({ start: day(1), end: day(30) })).toBe('day');
    expect(getGranularity({ start: new Date(2026, 0, 1), end: day(1) })).toBe('week');
  });
  test('each event lands in its own day', () => {
    const points = buildTrend([{ occurredAt: day(2, 9), signal: 'content' }, { occurredAt: day(2, 20), signal: 'content' }], { start: day(1), end: day(4) }, new Map([[day(3).toISOString(), 5]]));
    expect(points.map((point) => point.content)).toEqual([0, 2, 0, 0]);
    expect(points[2].members).toBe(5);
  });
  test('the most visited page comes first', () => {
    const visit = (route) => ({ occurredAt: day(1), route, domain: 'social' });
    expect(buildTopRoutes([visit('/a'), visit('/b'), visit('/b')]).map((route) => [route.route, route.views])).toEqual([['/b', 2], ['/a', 1]]);
  });
});
