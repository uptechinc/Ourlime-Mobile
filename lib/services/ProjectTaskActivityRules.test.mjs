import { expect, test } from 'bun:test';
const { projectTaskActivityRules: rules, readAuditChange } = await import('./ProjectTaskActivityRules');

const entry = (id, timestamp, action = 'update') => ({ id, timestamp, action, detail: '' });
test('merges oldest first and leaves out history that repeats a comment', () => {
  const items = rules.merge({ entries: [entry('c', '3')], hasMore: false }, { entries: [entry('x', '3', 'comment'), entry('b', '2'), entry('d', '4')], hasMore: false });
  expect(items.map((item) => item.id)).toEqual(['b', 'c', 'd']);
});
test('shows nothing older than the thread that still has pages, and pages that one', () => {
  const comments = { entries: [entry('c1', '1'), entry('c5', '5')], hasMore: false }; const history = { entries: [entry('h4', '4'), entry('h6', '6')], hasMore: true };
  expect(rules.merge(comments, history).map((item) => item.id)).toEqual(['h4', 'c5', 'h6']);
  expect(rules.behind(comments, history)).toEqual({ comments: false, history: true });
  expect(rules.behind({ ...comments, hasMore: true }, history)).toEqual({ comments: false, history: true });
});

const change = (id, minute, extra = {}) => ({ id, action: 'update', detail: '', userId: 'ana', timestamp: `2026-12-28T10:${String(minute).padStart(2, '0')}:00.000Z`, ...extra });
const names = { person: (id) => ({ me: 'You', ana: 'Ana' })[id] ?? 'Someone', milestone: () => 'Launch', day: (day) => (day === '2026-12-29' ? 'Dec 29' : day) };
const text = (extra, count = 1) => rules.text(change('x', 0, extra), count, names);
const none = { entries: [], hasMore: false };

test('quick repeats by one person become one line with the newest change', () => {
  const entries = [change('a', 1, { changed: ['dueDate'], to: '2026-12-30' }), change('b', 5, { changed: ['dueDate'], to: '2026-12-29' }), change('c', 6, { userId: 'me', changed: ['dueDate'] }), change('d', 40, { userId: 'me', changed: ['dueDate'] })];
  expect(rules.merge(none, { entries, hasMore: false }).map((item) => [item.id, item.count])).toEqual([['b', 2], ['c', 1], ['d', 1]]);
  const between = { entries: [{ id: 'talk', timestamp: '2026-12-28T10:03:00.000Z' }], hasMore: false };
  expect(rules.merge(between, { entries: entries.slice(0, 2), hasMore: false }).map((item) => item.id)).toEqual(['a', 'talk', 'b']);
});
test('a line names what changed', () => {
  expect(text({ changed: ['dueDate'], to: '2026-12-29' })).toBe('changed the due date to Dec 29');
  expect(text({ changed: ['dueDate'], to: '' })).toBe('removed the due date');
  expect(text({ changed: ['status'], to: 'In review' })).toBe('changed the status to In review');
  expect(text({ changed: ['assignees'], to: 'me,ana' })).toBe('assigned it to you, Ana');
  expect(text({ changed: ['assignees'], to: '' })).toBe('took everyone off the task');
  expect(text({ changed: ['description', 'tags'] })).toBe('changed the description and tags');
  expect(text({})).toBe('updated the task');
});
test('checklist items are called that, by name when it is known', () => {
  expect(text({ action: 'add_subtask', to: 'Buy tape' })).toBe('added a checklist item: Buy tape');
  expect(text({ action: 'toggle_subtask', to: 'Buy tape', changed: ['completed'] })).toBe('ticked off "Buy tape"');
  expect(text({ action: 'update_subtask', to: 'Buy tape', changed: ['reopened'] })).toBe('unticked "Buy tape"');
  expect(text({ action: 'update_subtask', to: 'Buy glue', changed: ['title'] })).toBe('renamed a checklist item to "Buy glue"');
  expect(text({ action: 'subtask_updated' })).toBe('changed a checklist item');
  expect(text({ action: 'add_subtask' }, 3)).toBe('added 3 checklist items');
});
test('a stored change that is not the expected shape is ignored', () => {
  expect(readAuditChange({ changed: ['title', 4], to: 7 })).toEqual({ changed: ['title'] });
  expect(readAuditChange({})).toEqual({});
});
