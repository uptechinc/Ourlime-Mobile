import { expect, mock, test } from 'bun:test';

mock.module('./ProjectWorkService', () => ({ projectWorkService: {}, projectWorkErrorMessage: (error) => error.message }));
const { projectMyWorkRules: rules } = await import('./ProjectMyWorkRules');
const { ProjectMyWorkService } = await import('./ProjectMyWorkService');
const { DEFAULT_WORKFLOW } = await import('../types/projectWork');

const TODAY = '2026-12-28';
const [TODO, , , DONE] = DEFAULT_WORKFLOW;
const task = (taskId, extra = {}) => ({
  projectId: 'p1', projectName: 'Plan', projectColor: '', taskId, title: taskId, status: 'todo', statusName: 'To do', statusColor: '', priority: 'medium',
  startDate: null, dueDate: null, completedAt: null, assignees: ['me'], assignedToAll: false, createdBy: 'me', version: 1, canEdit: true, subtasksDone: 0, subtasksTotal: 0, ...extra,
});
const work = (extra = {}) => ({ assigned: [], done: [], delegated: [], projects: [], reminders: [], truncated: false, ...extra });
const reminder = (id, extra = {}) => ({ id, title: id, note: '', projectId: '', taskId: '', remindAt: 1, repeat: 'none', status: 'scheduled', createdBy: 'me', userId: 'me', ...extra });
const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const ids = (state) => state.work.assigned.map((entry) => entry.taskId);

test('open tasks are grouped by when they are due, urgent first on the same day', () => {
  const rows = rules.rows(work({ assigned: [
    task('none'), task('later', { dueDate: '2027-01-05' }), task('week', { dueDate: '2027-01-04' }), task('today', { dueDate: '2026-12-28T17:00' }),
    task('late-low', { dueDate: '2026-12-01', priority: 'low' }), task('late-urgent', { dueDate: '2026-12-01', priority: 'urgent' }),
  ] }), 'assigned', TODAY);
  expect(rows.map((row) => (row.kind === 'group' ? `${row.label} ${row.count}` : row.task.taskId))).toEqual([
    'Overdue 2', 'late-urgent', 'late-low', 'Today 1', 'today', 'Next 7 days 1', 'week', 'Later 1', 'later', 'No date 1', 'none',
  ]);
});

test('finished tasks are grouped by the day they were finished, newest first', () => {
  const at = (day) => new Date(2026, 11, day, 12).toISOString();
  const rows = rules.rows(work({ done: [task('old', { completedAt: at(20) }), task('today', { completedAt: at(28) }), task('yesterday', { completedAt: at(27) }), task('unknown')] }), 'done', TODAY);
  expect(rows.filter((row) => row.kind === 'task').map((row) => row.task.taskId)).toEqual(['today', 'yesterday', 'old', 'unknown']);
  expect(rows.filter((row) => row.kind === 'group').map((row) => row.label).slice(0, 2)).toEqual(['Today', 'Yesterday']);
});

test('checklist items close the assigned list only, and an older server sends none', () => {
  const step = { projectId: 'p1', projectName: 'Plan', projectColor: '', taskId: 't', taskTitle: 'Move', stepId: 's', title: 'Buy tape', dueDate: null };
  expect(rules.rows(work({ assigned: [task('a')], steps: [step] }), 'assigned', TODAY).slice(-2)).toEqual([{ kind: 'group', id: 'steps', label: 'Checklist items', count: 1 }, { kind: 'step', step }]);
  expect(rules.rows(work({ steps: [step] }), 'delegated', TODAY)).toEqual([]);
  expect(rules.rows(work(), 'assigned', TODAY)).toEqual([]);
});

test('a new date moves the task and can be put back', () => {
  const start = work({ assigned: [task('a', { dueDate: '2026-12-01' })] });
  const moved = rules.withDueDate(start, task('a'), '2026-12-28');
  expect(moved.assigned[0].dueDate).toBe('2026-12-28');
  expect(rules.withDueDate(moved, task('a'), '2026-12-01').assigned[0].dueDate).toBe('2026-12-01');
});

test('the date text never repeats the group', () => {
  expect(rules.dueText({ dueDate: '2026-12-28' }, 'today', TODAY)).toBe('');
  expect(rules.dueText({ dueDate: '2026-12-28T17:00' }, 'today', TODAY)).toMatch(/5:00|17:00/);
  expect(rules.dueText({ dueDate: '2026-12-01' }, 'overdue', TODAY)).toBe('Dec 1');
  expect(rules.dueText({ dueDate: null }, 'none', TODAY)).toBe('');
});

test('finishing moves a task to Done, reopening brings it back, and twice is the same as once', () => {
  const start = work({ assigned: [task('a'), task('b')], delegated: [task('c', { assignees: ['ana'] })] });
  const finish = (value) => rules.withStatus(value, task('a'), DONE, 'me', '2026-12-28T10:00:00.000Z');
  const done = finish(start);
  expect(finish(done)).toEqual(done);
  expect([done.assigned.length, done.done[0].status, done.done[0].completedAt]).toEqual([1, 'done', '2026-12-28T10:00:00.000Z']);
  const open = rules.withStatus(done, done.done[0], TODO, 'me', '');
  expect([open.done.length, open.assigned.map((entry) => entry.taskId), open.assigned[1].completedAt]).toEqual([0, ['b', 'a'], null]);
  const given = rules.withStatus(start, start.delegated[0], DONE, 'me', '');
  expect([given.delegated.length, given.done.length]).toEqual([0, 0]);
  expect(rules.withStatus(given, start.delegated[0], TODO, 'me', '').delegated.length).toBe(1);
});

test('a new task goes to the list of who it is for, and the server copy wins', () => {
  expect(rules.withTask(work(), task('a'), 'me').assigned.length).toBe(1);
  expect(rules.withTask(work(), task('a', { assignees: ['ana'] }), 'me').delegated.length).toBe(1);
  expect(rules.withTask(work(), task('a', { assignees: [] }), 'me')).toEqual(work());
  expect(rules.withTask(work({ assigned: [task('a', { version: 4 })] }), task('a'), 'me').assigned).toEqual([task('a', { version: 4 })]);
});

test('reminders stay in time order without the finished ones', () => {
  const start = work({ reminders: [reminder('b', { remindAt: 5 })] });
  expect(rules.withReminder(start, reminder('a', { remindAt: 2 })).reminders.map((entry) => entry.id)).toEqual(['a', 'b']);
  expect(rules.withReminder(start, reminder('b', { status: 'done' })).reminders).toEqual([]);
});

test('the saved list shows first, a failed read keeps it, another account starts empty', async () => {
  const written = [];
  const service = new ProjectMyWorkService({ myWork: async () => { throw new Error('Offline'); } }, { read: async () => work({ assigned: [task('a')] }), write: async (userId) => { written.push(userId); } });
  await service.open('me');
  expect([ids(service.getState()), service.getState().error, service.getState().isLoading, written]).toEqual([['a'], 'Offline', false, []]);
  const opening = service.open('');
  expect(service.getState().work).toBe(null);
  await opening;
});

test('a refused change goes back and leaves the others', async () => {
  const service = new ProjectMyWorkService({ myWork: async () => work({ assigned: [task('a'), task('b')] }) }, { read: async () => null, write: async () => undefined });
  await service.open('me');
  const finish = (id) => (value) => rules.withStatus(value, task(id), DONE, 'me', '');
  const [first, second] = [deferred(), deferred()];
  const one = service.change(finish('a'), () => first.promise);
  const two = service.change(finish('b'), () => second.promise);
  expect(ids(service.getState())).toEqual([]);
  first.reject(new Error('No'));
  await expect(one).rejects.toThrow('No');
  expect(ids(service.getState())).toEqual(['a']);
  second.resolve();
  await two;
  expect(ids(service.getState())).toEqual(['a']);
});

test('an answer that left before a change was saved is asked for again', async () => {
  const old = deferred();
  const answers = [async () => work({ assigned: [task('a')] }), () => old.promise, async () => work({ done: [task('a', { status: 'done' })] })];
  const service = new ProjectMyWorkService({ myWork: () => answers.shift()() }, { read: async () => null, write: async () => undefined });
  await service.open('me');
  const reading = service.refresh();
  await service.change((value) => rules.withStatus(value, task('a'), DONE, 'me', ''), async () => undefined);
  old.resolve(work({ assigned: [task('a')] }));
  await reading;
  expect([ids(service.getState()), service.getState().work.done.length, answers.length]).toEqual([[], 1, 0]);
});
