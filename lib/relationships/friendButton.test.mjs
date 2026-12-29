import { expect, test } from 'bun:test';
const { friendButton } = await import('./friendButton.ts');

test('each side of a friendship gets its own button', () => {
  const label = (direction) => friendButton(direction, false, 'Priya').label;
  expect(['accepted', 'outgoing', 'incoming', 'none'].map(label)).toEqual(['Friends', 'Requested', 'Accept', 'Add Friend']);
});
test('nothing is guessed before the friendship is known', () => {
  expect(friendButton(null, false, 'Priya').label).toBe('');
  expect(friendButton(null, true, 'Priya').label).toBe('View Profile');
});
