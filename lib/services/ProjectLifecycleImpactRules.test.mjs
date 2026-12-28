import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const { EMPTY_LIFECYCLE_IMPACT_STATE, decodeLifecycleImpactState, decodePublicImpact } = await import('./ProjectLifecycleImpactRules.ts');

describe('lifecycle impact rules (app)', () => {
  test('unknown answers read as every feature off; features decode when on', () => {
    expect(decodeLifecycleImpactState(null)).toEqual(EMPTY_LIFECYCLE_IMPACT_STATE);
    const state = decodeLifecycleImpactState({ state: { features: { learningContext: true }, learningContext: { courseId: 'c1', courseTitle: 'Gardening', assignmentTitle: 'Plan' } } });
    expect(state.learningContext?.courseTitle).toBe('Gardening');
    expect(decodePublicImpact({ projectId: 'p1', beneficiaries: 'private' })).toEqual({ projectId: 'p1', title: 'Untitled project', summary: '', results: '', contributorNames: [], acceptedDeliverableCount: 0, completedAt: '', publishedAt: '' });
  });

  test('matches the website copy apart from the import path and header', () => {
    const strip = (source) => source.split('\n').filter((line) => !line.includes("from '@/") && !line.includes('Pure decoders and copy')).join('\n');
    const mobile = readFileSync(fileURLToPath(new URL('./ProjectLifecycleImpactRules.ts', import.meta.url)), 'utf8');
    const web = readFileSync(fileURLToPath(new URL('../../../lib/projects/ProjectLifecycleImpactRules.ts', import.meta.url)), 'utf8');
    expect(strip(mobile)).toBe(strip(web));
    const mobileTypes = readFileSync(fileURLToPath(new URL('../types/projectLifecycleImpact.ts', import.meta.url)), 'utf8');
    const webTypes = readFileSync(fileURLToPath(new URL('../../../shared/types/projectLifecycleImpact.ts', import.meta.url)), 'utf8');
    expect(mobileTypes).toBe(webTypes);
  });
});
