import { expect, test } from 'bun:test';

const { activityInOrder, addOlderActivity } = await import('./communityActivity.ts');

const item = (type, id, createdAt) => ({ type, id, createdAt, title: id, creatorId: 'u', creatorName: 'Ana' });
const ids = (items) => items.map((entry) => entry.id);

const loaded = [item('post', 'p3', '2026-03-03'), item('event', 'e2', '2026-02-02'), item('post', 'p2', '2026-02-01'), item('poll', 'q1', '2025-01-01')];

test('nothing older than the last loaded post shows while older posts remain', () => {
  expect(ids(activityInOrder(loaded, true))).toEqual(['p3', 'e2', 'p2']);
  expect(ids(activityInOrder(loaded, false))).toEqual(['p3', 'e2', 'p2', 'q1']);
  expect(ids(activityInOrder([item('poll', 'q1', '2025-01-01')], true))).toEqual(['q1']);
});

test('older posts are added once and in order', () => {
  const merged = addOlderActivity(loaded, [item('post', 'p2', '2026-02-01'), item('post', 'p1', '2025-06-01')]);
  expect(ids(merged)).toEqual(['p3', 'e2', 'p2', 'p1', 'q1']);
});
