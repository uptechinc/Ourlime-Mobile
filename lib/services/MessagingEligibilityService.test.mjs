import { beforeEach, expect, mock, test } from 'bun:test';

let answer;
let calls = 0;
mock.module('@/lib/services/ApiService', () => ({ apiService: { request: async () => { calls += 1; return answer; } } }));
const { messagingEligibilityService } = await import('./MessagingEligibilityService.ts');

beforeEach(() => { calls = 0; });

test('a refused message gives the reason the server knows', async () => {
  answer = { status: 'success', allowed: false, message: 'This person only accepts messages from friends.' };
  expect(await messagingEligibilityService.refusalReason(new Error('Missing or insufficient permissions.'), 'ben')).toBe('This person only accepts messages from friends.');
});

test('other failures have no such reason, and a lost connection asks nobody', async () => {
  answer = { status: 'success', allowed: true };
  expect(await messagingEligibilityService.refusalReason(new Error('permission-denied'), 'ben')).toBe(null);
  expect(calls).toBe(1);
  expect(await messagingEligibilityService.refusalReason(new Error('offline'), 'ben')).toBe(null);
  expect(calls).toBe(1);
});
