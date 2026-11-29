import { describe, expect, test } from 'bun:test';

const links = await import('./needsAttentionLinks.ts');
const item = (id, extra = {}) => ({ id, title: id, detail: 'Detail', target: { kind: 'enquiries' }, ...extra });

describe('needsAttentionRoute', () => {
  test('opens the app screen that settles each item', () => {
    expect(links.needsAttentionRoute({ kind: 'quote', quoteId: 'q 1', mode: 'received' })).toBe('/ehub/enquiries?tab=quotes&mode=received&quote=q%201');
    expect(links.needsAttentionRoute({ kind: 'enquiries' })).toBe('/ehub/enquiries?mode=received');
    expect(links.needsAttentionRoute({ kind: 'grading', courseId: 'c1', courseTitle: 'Maths & more', cohortIds: null })).toBe('/eLearning/instructor/grading/c1?title=Maths%20%26%20more');
    expect(links.needsAttentionRoute({ kind: 'grading', courseId: 'c1', courseTitle: 'A', cohortIds: ['k1', 'k2'] })).toBe('/eLearning/instructor/grading/c1?title=A&cohorts=k1%2Ck2');
    expect(links.needsAttentionRoute({ kind: 'assignment', courseId: 'c1', lessonId: 'l1' })).toBe('/eLearning/courses/c1/assignment/l1');
    expect(links.needsAttentionRoute({ kind: 'deliverables', projectId: 'p1' })).toBe('/projectManagement/p1?view=deliverables');
    expect(links.needsAttentionRoute({ kind: 'projectReview', projectId: 'p1' })).toBe('/projectManagement/p1/review');
    expect(links.needsAttentionRoute({ kind: 'task', projectId: 'p1', taskId: 't1' })).toBe('/projectManagement/p1?task=t1');
  });
});

describe('needsAttentionSections', () => {
  test('keeps product order, hides empty and unavailable groups and shows at most three items', () => {
    const sections = links.needsAttentionSections({
      generatedAt: '2026-11-28T00:00:00.000Z',
      groups: [
        { product: 'ehub', status: 'unavailable' },
        { product: 'elearning', status: 'ready', items: [item('a'), item('b'), item('c'), item('d')] },
        { product: 'eprojects', status: 'ready', items: [item('e')] },
      ],
    });
    expect(sections.map((section) => section.label)).toEqual(['eLearning', 'eProjects']);
    expect(sections[0].items.map((entry) => entry.id)).toEqual(['a', 'b', 'c']);
    expect(links.needsAttentionSections(null)).toEqual([]);
  });

  test('adds due dates and sends the local day', () => {
    expect(links.needsAttentionDetail(item('plain'))).toBe('Detail');
    expect(links.needsAttentionDetail(item('day', { dueDay: '2026-11-20' }), 'en-GB')).toBe('Detail · due 20 Nov');
    expect(links.needsAttentionDetail(item('due', { dueAt: 'not a date' }))).toBe('Detail');
    expect(links.localDayKey(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
  });
});
