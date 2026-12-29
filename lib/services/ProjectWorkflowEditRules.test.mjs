import { expect, test } from 'bun:test';
const { projectWorkflowEditRules: rules, STATUS_KINDS } = await import('./ProjectWorkflowEditRules');
const { DEFAULT_WORKFLOW } = await import('../types/projectWork');

const review = { id: 'review', name: 'Review', color: '#9333ea', category: 'in-progress' };
const testing = { id: 'testing', name: 'Testing', color: '#db2777', category: 'in-progress' };
const ids = (draft) => draft.workflow.map((status) => status.id);

test('a new status goes after the last of its kind, with a trimmed name', () => {
  const draft = rules.save(rules.start(DEFAULT_WORKFLOW), { ...review, name: ' Review ' });
  expect(ids(draft)).toEqual(['todo', 'in-progress', 'review', 'blocked', 'done', 'cancelled']);
  expect(draft.workflow[2].name).toBe('Review');
  expect(rules.hasChanged(draft, DEFAULT_WORKFLOW)).toBe(true);
  expect(rules.hasChanged(rules.start(DEFAULT_WORKFLOW), DEFAULT_WORKFLOW)).toBe(false);
});
test('moving stops at the ends', () => {
  const draft = rules.start(DEFAULT_WORKFLOW);
  expect(rules.shift(draft, 'todo', -1)).toBe(draft);
  expect(ids(rules.shift(draft, 'todo', 1)).slice(0, 2)).toEqual(['in-progress', 'todo']);
});
test('tasks of a removed status follow when their new status is removed too', () => {
  const saved = [...DEFAULT_WORKFLOW, review];
  let draft = rules.save(rules.start(saved), testing);
  draft = rules.remove(draft, 'review', 'testing', saved);
  expect(draft.moves).toEqual({ review: 'testing' });
  draft = rules.remove(draft, 'testing', 'done', saved);
  // "testing" was never saved, so only the saved status is named.
  expect(draft.moves).toEqual({ review: 'done' });
  expect(ids(draft)).toEqual(DEFAULT_WORKFLOW.map((status) => status.id));
});
test('every kind keeps a status, and standard statuses keep their kind', () => {
  const workflow = [...DEFAULT_WORKFLOW, review];
  expect(rules.canRemove(DEFAULT_WORKFLOW, 'done')).toBe(false);
  expect(rules.canRemove(workflow, 'in-progress')).toBe(true);
  expect(rules.canChangeKind(workflow, workflow[1])).toBe(false);
  expect(rules.canChangeKind(workflow, review)).toBe(true);
  expect(rules.canChangeKind(workflow.filter((status) => status.id !== 'in-progress'), review)).toBe(false);
  expect(STATUS_KINDS.map((kind) => kind.value)).toEqual(DEFAULT_WORKFLOW.map((status) => status.category));
});
test('names are needed and unique', () => {
  expect(rules.problem(DEFAULT_WORKFLOW, { ...review, name: ' ' })).toBe('Give the status a name.');
  expect(rules.problem(DEFAULT_WORKFLOW, { ...review, name: 'DONE' })).toBe('Another status has this name.');
  expect(rules.problem(DEFAULT_WORKFLOW, DEFAULT_WORKFLOW[3])).toBe('');
});
