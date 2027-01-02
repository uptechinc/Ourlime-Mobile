import { expect, test } from 'bun:test';
import { createPlacingSession, isPlacingCall } from './placingCall.ts';

test('a call shows at once, before the server has given it an id', () => {
  const callee = { userId: 'ben', displayName: 'Ben B', userName: 'ben', profilePicture: '' };
  const session = createPlacingSession('ann', callee, 'video');
  expect(isPlacingCall(session)).toBe(true);
  expect(isPlacingCall({ ...session, id: 'call1' })).toBe(false);
});
