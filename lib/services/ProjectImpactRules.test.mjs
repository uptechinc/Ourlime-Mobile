import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { decodeOutcomeCredits, decodeReviewRecords, evidenceAddedSince, myCredit, outcomePreview, reviewedVersionLabel } = await import('./ProjectImpactRules.ts');

describe('review records', () => {
  test('decode tolerates older and malformed records', () => {
    expect(decodeReviewRecords(undefined)).toEqual([]);
    const [record] = decodeReviewRecords([{ revision: 2, decision: 'accepted', decidedRole: 'stakeholder', criteriaCount: 3, evidence: [{ id: 'e1', kind: 'file', name: 'Plan.pdf' }, { kind: 'link' }] }]);
    expect(record.evidence).toEqual([{ id: 'e1', kind: 'file', name: 'Plan.pdf' }]);
    expect(reviewedVersionLabel(record)).toBe('Version 2: 1 piece of evidence, 3 criteria');
    expect(evidenceAddedSince(record, ['e1', 'e9'])).toEqual(['e9']);
  });
});

describe('contributor consent', () => {
  test('the preview names only consenting current members', () => {
    const credits = decodeOutcomeCredits({ alice: { status: 'consented' }, bob: { status: 'pending' }, carol: { status: 'consented' }, eve: { status: 'yes' } });
    const preview = outcomePreview({ summary: 'S', results: 'R', acceptedDeliverables: [], credits }, (uid) => uid === 'alice');
    expect(preview.contributorIds).toEqual(['alice']);
    expect(preview.waitingCount).toBe(1);
    expect(myCredit(credits, 'eve')).toBeNull();
  });
});

test('the rules stay identical to the website copy apart from the type import and header', () => {
  const strip = (source) => source.split('\n').slice(7).join('\n');
  const mobile = readFileSync(fileURLToPath(new URL('./ProjectImpactRules.ts', import.meta.url)), 'utf8');
  const web = readFileSync(fileURLToPath(new URL('../../../lib/projects/ProjectImpactRules.ts', import.meta.url)), 'utf8');
  expect(strip(mobile)).toBe(strip(web));
});
