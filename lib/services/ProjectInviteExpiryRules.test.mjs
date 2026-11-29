import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { MAX_TIMER_DELAY_MS, projectInviteExpiryRules: rules } = await import('./ProjectInviteExpiryRules.ts');

const now = Date.parse('2026-11-28T12:00:00.000Z');
const timestamp = (millis) => ({ toMillis: () => millis });
const pending = (inviteExpiresAt) => ({ role: 'member', membershipStatus: 'pending', ...(inviteExpiresAt === undefined ? {} : { inviteExpiresAt }) });

describe('ProjectInviteExpiryRules (native copy; same rule as projectInviteExpired in firestore.rules)', () => {
  test('is byte-identical to the website copy', () => {
    const read = (relative) => readFileSync(join(dirname(fileURLToPath(import.meta.url)), relative), 'utf8').replace(/\r\n/g, '\n');
    expect(read('./ProjectInviteExpiryRules.ts')).toBe(read('../../../lib/projects/ProjectInviteExpiryRules.ts'));
  });

  test('a pending entry expires at its ISO (to the second), Timestamp or integer-millisecond expiry', () => {
    expect(rules.expired(pending('2026-11-28T12:00:00Z'), now)).toBe(true);
    expect(rules.expired(pending('2026-11-28T12:00:00.900Z'), now)).toBe(true);
    expect(rules.expired(pending('2026-11-28T12:00:01Z'), now)).toBe(false);
    expect(rules.expired(pending('2999-13-45T00:00:00Z'), now)).toBe(true);
    expect(rules.expired(pending(timestamp(now)), now)).toBe(true);
    expect(rules.expired(pending(timestamp(now + 1)), now)).toBe(false);
    expect(rules.expired(pending(now), now)).toBe(true);
    expect(rules.expired(pending(now + 1), now)).toBe(false);
  });

  test('shapes the rules ignore, accepted members and other statuses never expire', () => {
    for (const value of ['2020-01-01', '2020-01-01T00:00:00+00:00', 'yesterday', now - 0.5, { seconds: 1, nanoseconds: 0 }, null]) {
      expect(rules.expired(pending(value), now)).toBe(false);
    }
    expect(rules.expired(pending(), now)).toBe(false);
    expect(rules.expired({ membershipStatus: 'accepted', inviteExpiresAt: '2020-01-01T00:00:00Z' }, now)).toBe(false);
    // Before this helper the app treated any non-accepted status with a past expiry as expired; the rules do not.
    expect(rules.expired({ membershipStatus: 'declined', inviteExpiresAt: '2020-01-01T00:00:00Z' }, now)).toBe(false);
    expect(rules.expired(undefined, now)).toBe(false);
  });

  test('expiredForViewer hides only the viewer\'s own expired invitation, never the owner\'s project', () => {
    const project = { ownerId: 'owner', teamMembers: { owner: { membershipStatus: 'accepted' }, late: pending(timestamp(now - 1)), soon: pending(now + 60_000) } };
    expect(rules.expiredForViewer(project, 'late', now)).toBe(true);
    expect(rules.expiredForViewer(project, 'soon', now)).toBe(false);
    expect(rules.expiredForViewer(project, 'owner', now)).toBe(false);
    expect(rules.expiredForViewer({ ...project, ownerId: 'late' }, 'late', now)).toBe(false);
    expect(rules.expiredForViewer(undefined, 'late', now)).toBe(false);
  });
});

describe('ProjectInviteExpiryRules timing (native directory hides an invite at its expiry)', () => {
  const expiryOf = (entry) => entry.expiresAt;

  test('pendingExpiryMs, timerDelayMs and visible', () => {
    expect(rules.pendingExpiryMs(pending(timestamp(now + 5)))).toBe(now + 5);
    expect(rules.pendingExpiryMs(pending('2999-13-45T00:00:00Z'))).toBeNull();
    expect(rules.pendingExpiryMs({ membershipStatus: 'accepted', inviteExpiresAt: now })).toBeNull();
    expect(rules.timerDelayMs([now + 60_000, undefined, now + 5_000], now)).toBe(5_000);
    expect(rules.timerDelayMs([now - 1], now)).toBe(0);
    expect(rules.timerDelayMs([null, undefined], now)).toBeNull();
    expect(rules.timerDelayMs([now + 30 * 86_400_000], now)).toBe(MAX_TIMER_DELAY_MS);
    const later = [{ id: 'joined' }, { id: 'soon', expiresAt: now + 1 }];
    expect(rules.visible(later, expiryOf, now)).toBe(later);
    expect(rules.visible(later, expiryOf, now + 1).map((entry) => entry.id)).toEqual(['joined']);
  });

  test('one re-armed timer hides each invite at its expiry, including one beyond the setTimeout limit', () => {
    const farAway = now + MAX_TIMER_DELAY_MS + 1_000;
    let list = [{ id: 'joined' }, { id: 'a', expiresAt: now + 2_000 }, { id: 'c', expiresAt: farAway }];
    let clock = now;
    const hiddenAt = {};
    for (let step = 0; step < 10; step += 1) {
      const delay = rules.timerDelayMs(list.map(expiryOf), clock);
      if (delay === null) break;
      clock += delay;
      const next = rules.visible(list, expiryOf, clock);
      for (const entry of list) if (!next.includes(entry)) hiddenAt[entry.id] = clock;
      list = next;
    }
    expect(hiddenAt).toEqual({ a: now + 2_000, c: farAway });
    expect(list.map((entry) => entry.id)).toEqual(['joined']);
  });
});
