import { describe, expect, test } from 'bun:test';

const { blockableLearners, blockDetail, decodeLicenceBlockPage, mergeBlockPages } = await import('./MediaLicenceBlockRules.ts');

const learner = (userId, displayName) => ({ userId, displayName, cohortId: '', enrollmentStatus: 'active', progress: 0, enrolledAt: null });
const block = (userId, overrides = {}) => ({ userId, displayName: userId, blockedAt: '2026-11-28T12:00:00.000Z', blockedByRole: 'instructor', licencesRevoked: 0, ...overrides });

describe('media licence blocks', () => {
  test('decodes a page, dropping entries without a learner and reading unknown values safely', () => {
    expect(decodeLicenceBlockPage({
      blocks: [
        { userId: 'a', displayName: 'Amy B.', blockedAt: '2026-11-28T12:00:00.000Z', blockedByRole: 'instructor', licencesRevoked: 2 },
        { userId: 'b', blockedByRole: 'owner', licencesRevoked: -1 },
        { displayName: 'No id' },
        'junk',
      ],
      nextCursor: 'b',
    })).toEqual({
      blocks: [
        { userId: 'a', displayName: 'Amy B.', blockedAt: '2026-11-28T12:00:00.000Z', blockedByRole: 'instructor', licencesRevoked: 2 },
        { userId: 'b', displayName: 'Learner', blockedAt: null, blockedByRole: 'admin', licencesRevoked: null },
      ],
      nextCursor: 'b',
    });
    expect(decodeLicenceBlockPage(null)).toEqual({ blocks: [], nextCursor: null });
  });

  test('blockable learners leave out the blocked ones and sort by name', () => {
    const roster = [learner('b', 'Zed'), learner('a', 'Amy'), learner('c', 'Cal'), learner('', 'Nobody')];
    expect(blockableLearners(roster, [block('c')]).map((entry) => entry.userId)).toEqual(['a', 'b']);
  });

  test('pages merge without repeating a learner', () => {
    expect(mergeBlockPages([block('a'), block('b')], [block('b'), block('c')]).map((entry) => entry.userId)).toEqual(['a', 'b', 'c']);
  });

  test('detail names the role, the date and the revoked count', () => {
    const date = () => '28 Nov 2026';
    expect(blockDetail(block('a', { licencesRevoked: 1 }), date)).toBe('Blocked by the instructor on 28 Nov 2026 · 1 licence revoked');
    expect(blockDetail(block('a', { blockedByRole: 'admin', licencesRevoked: 3 }), date)).toBe('Blocked by an administrator on 28 Nov 2026 · 3 licences revoked');
    expect(blockDetail(block('a', { blockedAt: null, licencesRevoked: null }), date)).toBe('Blocked by the instructor');
  });
});
