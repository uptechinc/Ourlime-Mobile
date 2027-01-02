import { describe, expect, mock, test } from 'bun:test';

mock.module('@/lib/firebaseConfig', () => ({ app: {}, auth: { currentUser: { uid: 'me' } } }));
mock.module('./ProjectService', () => ({ projectService: {} }));
mock.module('./ContentDraftService', () => ({ contentDraftService: { newId: async () => `id${++ids}` } }));
mock.module('./NativeSessionService', () => ({ nativeSessionService: { assertOwner: () => undefined } }));
mock.module('./PageAccessService', () => ({ pageAccessService: { assertMutation: () => undefined } }));
const calls = [];
let answer = async () => ({ data: {} });
mock.module('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => async (input) => { calls.push(input); return await answer(input); } }));
let ids = 0;

const { ProjectTaskActionService } = await import('./ProjectTaskActionService');
const { ProjectTaskOverlay, applyBulkPatch, applyTaskUpdate } = await import('./ProjectTaskOverlay');
const { ProjectWorkService, projectWorkErrorMessage } = await import('./ProjectWorkService');
const { ProjectWorkspaceLiveService } = await import('./ProjectWorkspaceLiveService');

const NOW = '2026-12-28T10:00:00.000Z';
const task = (id, extra = {}) => ({
  id, title: id, description: '', status: 'todo', priority: 'medium', assignee: '', assignees: [], dueDate: '', createdBy: 'me', createdAt: '', updatedAt: '',
  subTasks: [], comments: [], attachments: [], timeEntries: [], estimatedTime: 0, tags: [], progress: 0, version: 1, ...extra,
});
const failure = (code, message = 'No') => Object.assign(new Error(message), { code });
const deferred = () => { let resolve; let reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };

describe('task change rules', () => {
  test('a status change sets progress, the finish time and clears the own status like the server', () => {
    const custom = task('a', { statusId: 'review', status: 'in-progress', subTasks: [{ id: 's', title: 's', completed: true, createdAt: '' }, { id: 't', title: 't', completed: false, createdAt: '' }] });
    const done = applyTaskUpdate(custom, { status: 'done' }, NOW);
    expect(done).toMatchObject({ status: 'done', statusId: undefined, progress: 100, completedAt: NOW });
    expect(applyTaskUpdate(done, { status: 'todo' }, NOW)).toMatchObject({ progress: 50, completedAt: null });
    expect(applyTaskUpdate(custom, { status: 'in-progress' }, NOW).statusId).toBe('review');
  });
  test('a bulk change adds and removes people and tags on what the task has', () => {
    const result = applyBulkPatch(task('a', { assignee: 'x', assignees: ['x', 'y'], tags: ['one'], assignedToAll: true }), { addAssignees: ['z'], removeAssignees: ['x'], addTags: ['one', 'two'], dueDate: null }, NOW);
    expect(result).toMatchObject({ assignee: 'y', assignees: ['y', 'z'], tags: ['one', 'two'], dueDate: '', assignedToAll: false });
  });
});

describe('optimistic changes', () => {
  test('a change shows at once and stays until the list has the saved version', async () => {
    const overlay = new ProjectTaskOverlay(); const saving = deferred();
    const service = new ProjectTaskActionService({ updateTask: () => saving.promise }, {}, overlay);
    const pending = service.update('p', 'a', { title: 'New' });
    expect(overlay.apply('p', [task('a')])[0].title).toBe('New');
    saving.resolve(2); await pending;
    expect(overlay.apply('p', [task('a')])[0]).toMatchObject({ title: 'New', version: 2 });
    expect(overlay.apply('p', [task('a', { version: 2, title: 'Server' })])[0].title).toBe('Server');
  });
  test('a failed change goes back and rejects, leaving other changes', async () => {
    const overlay = new ProjectTaskOverlay(); let count = 0; const listener = () => { count += 1; };
    overlay.subscribe('p', listener);
    const service = new ProjectTaskActionService({ updateTask: async (_p, _t, updates) => { if (updates.title) throw failure('functions/permission-denied'); return 2; } }, {}, overlay);
    const other = service.update('p', 'a', { priority: 'high' });
    await expect(service.update('p', 'a', { title: 'New' })).rejects.toThrow('No');
    await other;
    expect(overlay.apply('p', [task('a')])[0]).toMatchObject({ title: 'a', priority: 'high' });
    expect(count).toBe(4);
  });
  test('quick create shows the task with the person who will get it, once', async () => {
    const overlay = new ProjectTaskOverlay(); const saving = deferred(); const created = [];
    const work = new ProjectWorkService();
    const service = new ProjectTaskActionService({ defaultAssignee: () => 'lead', createFullTask: async (...args) => { created.push(args); await saving.promise; } }, work, overlay);
    const pending = service.quickCreate({ id: 'p' }, [], { title: '  Buy paint ' });
    await Promise.resolve(); await Promise.resolve();
    const shown = overlay.apply('p', [task('a')]);
    expect(shown[1]).toMatchObject({ title: 'Buy paint', assignee: 'lead', version: 0, createdBy: 'me' });
    saving.resolve(); const id = await pending;
    expect(created[0][2]).toBe(id);
    expect(overlay.apply('p', [task(id, { title: 'Buy paint' })])).toHaveLength(1);
  });
  test('quick create keeps the same task ID after a lost answer and a new one after a refusal', async () => {
    const seen = []; const errors = [failure('functions/unavailable'), failure('functions/permission-denied')];
    const service = new ProjectTaskActionService({ defaultAssignee: () => '', createFullTask: async (_p, _m, id) => { seen.push(id); const error = errors.shift(); if (error) throw error; } }, new ProjectWorkService(), new ProjectTaskOverlay());
    const run = () => service.quickCreate({ id: 'p' }, [], { title: 'Same' });
    await run().catch(() => undefined); await run().catch(() => undefined); await run();
    expect(seen[1]).toBe(seen[0]);
    expect(seen[2]).not.toBe(seen[1]);
  });
  test('bulk changes keep what was saved and take back what was refused', async () => {
    const overlay = new ProjectTaskOverlay();
    const service = new ProjectTaskActionService({}, { bulkUpdate: async () => [{ taskId: 'a', ok: true, version: 2, error: '' }, { taskId: 'b', ok: false, version: 1, error: 'No' }] }, overlay);
    const tasks = [task('a'), task('b')];
    await service.bulkUpdate('p', tasks, { status: 'done' });
    expect(overlay.apply('p', tasks).map((entry) => entry.status)).toEqual(['done', 'todo']);
  });
  test('an archived task comes back with the version its archiving answered; the rest are counted', async () => {
    const overlay = new ProjectTaskOverlay(); const restored = []; let running = 0; let most = 0;
    const service = new ProjectTaskActionService({
      archiveTask: async () => 4,
      restoreTask: async (_p, id, version) => { running += 1; most = Math.max(most, running); await Promise.resolve(); running -= 1; if (id === 'bad') throw failure('functions/aborted'); restored.push([id, version]); },
    }, {}, overlay);
    expect(await service.archive('p', 'a')).toBe(4);
    expect(overlay.apply('p', [{ id: 'a', version: 3 }])).toEqual([]);
    expect(await service.bulkRestore('p', [{ taskId: 'a', version: 4 }, { taskId: 'bad', version: 2 }, ...Array.from({ length: 10 }, (_, index) => ({ taskId: `t${index}`, version: 1 }))])).toBe(1);
    expect(restored[0]).toEqual(['a', 4]);
    expect(most).toBeLessThanOrEqual(5);
    expect(overlay.apply('p', [{ id: 'a', version: 3 }])).toHaveLength(1);
  });
});

describe('manageProjectWork client', () => {
  test('bulk changes go 50 at a time and a failed batch is reported per task', async () => {
    calls.length = 0;
    answer = async (input) => { if (calls.length === 2) throw failure('functions/unavailable'); return { data: { results: input.tasks.map((entry) => ({ taskId: entry.taskId, ok: true, version: 2, error: '' })) } }; };
    const results = await new ProjectWorkService().bulkUpdate('p', Array.from({ length: 60 }, (_, index) => ({ taskId: `t${index}`, version: 1 })), { priority: 'low' });
    expect(calls.map((call) => call.tasks.length)).toEqual([50, 10]);
    expect(results.filter((result) => result.ok)).toHaveLength(50);
    expect(results[59].error).toContain('could not be reached');
  });
  test('the same bulk change sent again after a lost answer keeps its operation ID', async () => {
    calls.length = 0; let first = true;
    answer = async () => { if (first) { first = false; throw failure('functions/deadline-exceeded'); } return { data: { results: [] } }; };
    const service = new ProjectWorkService(); const run = () => service.bulkArchive('p', [{ taskId: 'a', version: 1 }]);
    await run().catch(() => undefined); await run(); await run();
    expect(calls[1].operationId).toBe(calls[0].operationId);
    expect(calls[2].operationId).not.toBe(calls[1].operationId);
  });
  test('messages say what the server said, or that it was not reached', () => {
    expect(projectWorkErrorMessage(failure('functions/failed-precondition', 'Full'))).toBe('Full');
    expect(projectWorkErrorMessage(failure('functions/not-found', 'not-found'), 'Not saved.')).toBe('Not saved.');
    expect(projectWorkErrorMessage(failure('functions/internal', 'INTERNAL'))).toContain('could not be reached');
  });
});

describe('the copy on the phone', () => {
  const start = (saved) => {
    const updates = []; const forgotten = []; const savedParts = []; let source; let fail;
    const cache = { read: async () => saved, save: (_u, _p, part, data) => savedParts.push([part, data]), flush: () => undefined, discard: () => undefined, forget: async () => { forgotten.push(1); } };
    const stop = new ProjectWorkspaceLiveService(cache, new ProjectTaskOverlay()).tasks({
      viewerId: 'me', projectId: 'p', isCurrent: () => true, subscribe: (onUpdate, onError) => { source = onUpdate; fail = onError; return () => undefined; },
      onUpdate: (update) => updates.push(update), onError: () => undefined,
    });
    return { updates, forgotten, savedParts, stop, send: (update) => source(update), fail: (error) => fail(error) };
  };
  test('shows the saved tasks first, marked as still loading, then the live ones', async () => {
    const run = start([task('old')]);
    await Promise.resolve(); await Promise.resolve();
    expect(run.updates.map((update) => update.status)).toEqual(['ready', 'loading']);
    run.send({ status: 'ready', entries: [task('live')] });
    expect(run.updates.at(-1).entries[0].id).toBe('live');
    expect(run.savedParts).toHaveLength(1);
  });
  test('a late saved copy never replaces live tasks, and losing access deletes it', async () => {
    const run = start([task('old')]);
    run.send({ status: 'ready', entries: [] });
    await Promise.resolve(); await Promise.resolve();
    expect(run.updates).toEqual([{ status: 'ready', entries: [] }]);
    run.fail(failure('permission-denied'));
    expect(run.forgotten).toHaveLength(1);
  });
});
