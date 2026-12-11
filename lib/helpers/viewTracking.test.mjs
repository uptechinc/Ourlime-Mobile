import { describe, expect, test } from 'bun:test';
const { ViewTracker, VIEW_REPEAT_WINDOW_MS, formatCompactCount } = await import('./viewTracking.ts');

describe('ViewTracker', () => {
    test('sends each item once per repeat window, in one batch', async () => {
        let now = 1_000;
        const batches = [];
        const tracker = new ViewTracker(async (items) => { batches.push(items); }, () => now);
        expect(tracker.track('post', 'a')).toBe(true);
        expect(tracker.track('post', 'a')).toBe(false);
        expect(tracker.track('lime', 'a')).toBe(true);
        await tracker.flush();
        expect(batches).toEqual([[{ kind: 'post', id: 'a' }, { kind: 'lime', id: 'a' }]]);
        now += VIEW_REPEAT_WINDOW_MS - 1;
        expect(tracker.track('post', 'a')).toBe(false);
        now += 1;
        expect(tracker.track('post', 'a')).toBe(true);
        await tracker.flush();
        expect(batches.length).toBe(2);
    });

    test('a failed send is dropped, not retried', async () => {
        let calls = 0;
        const tracker = new ViewTracker(async () => { calls += 1; throw new Error('offline'); });
        tracker.track('post', 'b');
        await tracker.flush();
        await tracker.flush();
        expect(calls).toBe(1);
        expect(tracker.pending()).toBe(0);
    });
});

describe('formatCompactCount', () => {
    test('formats like Instagram', () => {
        expect(formatCompactCount(0)).toBe('0');
        expect(formatCompactCount(999)).toBe('999');
        expect(formatCompactCount(1_234)).toBe('1.2K');
        expect(formatCompactCount(12_999)).toBe('12.9K');
        expect(formatCompactCount(250_400)).toBe('250K');
        expect(formatCompactCount(2_500_000)).toBe('2.5M');
        expect(formatCompactCount(undefined)).toBe('0');
    });
});
