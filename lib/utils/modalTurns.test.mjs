import { expect, test } from 'bun:test';

const { ModalTurns } = await import('./modalTurns.ts');

test('a Modal waits for the one that is closing, and only for that', () => {
  const turns = new ModalTurns();
  expect(turns.waitMs(1000)).toBe(0);
  turns.closed(1000, 400);
  expect(turns.waitMs(1000)).toBe(400);
  expect(turns.waitMs(1250)).toBe(150);
  expect(turns.waitMs(1400)).toBe(0);
  // A second one that leaves at once does not shorten the wait for the first.
  turns.closed(2000, 400);
  turns.closed(2010, 100);
  expect(turns.waitMs(2010)).toBe(390);
});
