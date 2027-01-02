import { describe, expect, mock, test } from 'bun:test';

mock.module('@react-native-async-storage/async-storage', () => ({ default: {} }));
const { EMPTY_TASK_FILTER, projectTaskFilterRules } = await import('./ProjectTaskFilterRules');
const { projectTaskGroupRules } = await import('./ProjectTaskGroupRules');
const { pastedTitles } = await import('./ProjectTaskPasteRules');
const { projectTaskOrderRules } = await import('./ProjectTaskOrderRules');
const { projectDashboardRules } = await import('./ProjectDashboardRules');
const { projectWorkloadRules } = await import('./ProjectWorkloadRules');
const { DEFAULT_VIEW_PREFERENCES, ProjectViewPreferenceService } = await import('./ProjectViewPreferenceService');
const { readWorkflow } = await import('../types/projectWork');

const TODAY = '2026-12-28'; // a Monday
const workflow = readWorkflow(undefined);
const task = (id, extra = {}) => ({
  id, title: id, description: '', status: 'todo', priority: 'medium', assignee: '', assignees: [], assignedToAll: false, dueDate: '', createdBy: 'me', createdAt: '', updatedAt: '',
  subTasks: [], comments: [], attachments: [], timeEntries: [], estimatedTime: 0, tags: [], progress: 0, ...extra,
});
const members = [{ id: 'ana', name: 'Ana', avatar: '', role: 'member' }, { id: 'me', name: 'Zed', avatar: '', role: 'owner' }];
const milestones = [{ id: 'm1', name: 'Launch', dueDate: '2027-01-10', color: '', completed: false, createdBy: 'me' }];
const source = { workflow, members, milestones, currentUserId: 'me', canAssignOthers: true, today: TODAY };
const ids = (tasks) => tasks.map((entry) => entry.id);
const filterIds = (tasks, filter) => ids(projectTaskFilterRules.apply(tasks, { ...EMPTY_TASK_FILTER, ...filter }, { workflow, today: TODAY }));

describe('ProjectTaskFilterRules', () => {
  const tasks = [
    task('late', { dueDate: '2026-12-20', assignee: 'ana', assignees: ['ana'] }),
    task('soon', { dueDate: '2027-01-04', priority: 'urgent', assignedToAll: true, dependencies: ['late'] }),
    task('done', { status: 'done', dueDate: '2026-12-20', completedAt: '2026-12-28T12:00:00.000Z', milestoneId: 'm1' }),
    task('old', { archived: true }),
  ];
  test('leaves archived tasks out and applies each filter', () => {
    expect(filterIds(tasks, {})).toEqual(['late', 'soon', 'done']);
    expect(filterIds(tasks, { state: 'open' })).toEqual(['late', 'soon']);
    expect(filterIds(tasks, { due: 'overdue' })).toEqual(['late']);
    expect(filterIds(tasks, { due: 'this_week' })).toEqual(['soon']);
    expect(filterIds(tasks, { people: ['ana'] })).toEqual(['late', 'soon']);
    expect(filterIds(tasks, { people: ['unassigned'] })).toEqual(['done']);
    expect(filterIds(tasks, { people: ['ana', 'unassigned'] })).toEqual(['late', 'soon', 'done']);
    expect(filterIds(tasks, { statusIds: ['done', 'blocked'] })).toEqual(['done']);
    expect(filterIds([task('a', { tags: ['ui'] }), task('b', { tags: ['api', 'ui'] }), task('c')], { tags: ['api', 'docs'] })).toEqual(['b']);
    expect(filterIds(tasks, { milestoneIds: ['none'] })).toEqual(['late', 'soon']);
    expect(filterIds(tasks, { finishedWeek: TODAY })).toEqual(['done']);
    expect(filterIds(tasks, { isWaiting: true })).toEqual(['soon']);
    expect(filterIds(tasks, { search: ' SOO ' })).toEqual(['soon']);
  });
  test('names each filter that is on and takes one off', () => {
    const filter = { ...EMPTY_TASK_FILTER, search: 'x', people: ['ana', 'unassigned'], statusIds: ['todo'], milestoneIds: ['none'] };
    const chips = projectTaskFilterRules.chips(filter, { workflow, personName: () => 'Ana', milestoneName: () => '' });
    expect(chips.map((chip) => chip.label)).toEqual(['Ana', 'Unassigned', 'To do', 'No milestone']);
    expect(projectTaskFilterRules.pickedCount(filter)).toBe(4);
    expect(projectTaskFilterRules.without(filter, chips[0]).people).toEqual(['unassigned']);
  });
  test('a Sunday belongs to the week of the Monday before it', () => {
    expect(projectTaskFilterRules.weekStart('2027-01-03')).toBe(TODAY);
    expect(projectTaskFilterRules.weekStart(TODAY)).toBe(TODAY);
  });
  test('broken stored values become any', () => {
    expect(projectTaskFilterRules.read({ priority: 'huge', due: 5, person: 'ana', search: 'kept?' })).toEqual({ ...EMPTY_TASK_FILTER, people: ['ana'] });
    expect(projectTaskFilterRules.read({ people: ['ana', 4, 'ana'], priorities: ['high', 'huge'], milestoneId: 'm1', tags: ['ui'] })).toEqual({ ...EMPTY_TASK_FILTER, people: ['ana'], priorities: ['high'], milestoneIds: ['m1'], tags: ['ui'] });
    expect(projectTaskFilterRules.read(null)).toEqual(EMPTY_TASK_FILTER);
  });
});

describe('ProjectTaskGroupRules', () => {
  test('status groups keep empty open columns, and finished ones only on the board', () => {
    const keys = (keepEmpty) => projectTaskGroupRules.build([task('a')], 'status', source, keepEmpty).map((group) => group.key);
    expect(keys(false)).toEqual(['todo', 'in-progress', 'blocked']);
    expect(keys(true)).toEqual(['todo', 'in-progress', 'blocked', 'done', 'cancelled']);
  });
  test('a shared task is in the group of each person, me first, and someone who left keeps theirs', () => {
    const groups = projectTaskGroupRules.build([task('a', { assignee: 'ana', assignees: ['ana', 'me'] }), task('b', { assignee: 'gone', assignees: ['gone'] })], 'person', source);
    expect(groups.map((group) => [group.label, ids(group.tasks)])).toEqual([['Me', ['a']], ['Ana', ['a']], ['Former member', ['b']]]);
    expect(groups[1].place).toEqual({ assignee: 'ana', assignees: ['ana'] });
    expect(groups[2].place).toBeNull();
  });
  test('someone invited is named so, and finished tasks come after open ones in their group', () => {
    const invited = [{ id: 'bo', name: 'Bo', avatar: '', role: 'member', membershipStatus: 'pending' }];
    const tasks = [task('done', { status: 'done', dueDate: '2026-12-01', assignee: 'bo', assignees: ['bo'] }), task('open', { assignee: 'bo', assignees: ['bo'] })];
    expect(projectTaskGroupRules.build(tasks, 'person', { ...source, invited }).map((group) => [group.label, ids(group.tasks)])).toEqual([['Bo (invited)', ['open', 'done']]]);
    expect(['status', 'due', 'person', 'priority', 'milestone'].filter((groupBy) => projectTaskGroupRules.isMixed(groupBy))).toEqual(['person', 'priority', 'milestone']);
  });
  test('contributors add only to their own group', () => {
    const groups = projectTaskGroupRules.build([task('a', { assignee: 'ana', assignees: ['ana'] })], 'person', { ...source, canAssignOthers: false });
    expect(groups[0].place).toBeNull();
  });
  test('due groups give a new task a day inside the group', () => {
    const tasks = [task('late', { dueDate: '2026-12-01' }), task('today', { dueDate: TODAY }), task('week', { dueDate: '2027-01-04' }), task('later', { dueDate: '2027-01-05' }), task('none'), task('done', { status: 'done', dueDate: '2026-12-01' })];
    const groups = projectTaskGroupRules.build(tasks, 'due', source);
    expect(groups.map((group) => [group.key, group.place?.dueDate ?? null])).toEqual([['overdue', null], ['today', TODAY], ['week', '2026-12-29'], ['later', '2027-01-05'], ['no_date', ''], ['finished', null]]);
  });
  test('a new task gets what the filter asks for', () => {
    const filter = { ...EMPTY_TASK_FILTER, priorities: ['high'], people: ['me'], milestoneIds: ['none'], statusIds: ['blocked'] };
    expect(projectTaskGroupRules.placeFor({}, filter, source)).toEqual({ status: 'blocked', priority: 'high', assignee: 'me', assignees: ['me'] });
    expect(projectTaskGroupRules.placeFor({ assignedToAll: true, status: 'todo' }, filter, source)).toEqual({ status: 'todo', priority: 'high', assignedToAll: true });
    expect(projectTaskGroupRules.placeFor({}, { ...EMPTY_TASK_FILTER, priorities: ['high', 'low'], tags: ['ui'] }, source)).toEqual({ tags: ['ui'] });
  });
});

describe('ProjectTaskOrderRules', () => {
  const tasks = [
    task('old', { title: 'B', createdAt: '2026-12-01T00:00:00.000Z', dueDate: '2027-02-01', priority: 'low' }), task('new', { title: 'C', createdAt: '2026-12-20T00:00:00.000Z', priority: 'urgent' }),
    task('first', { title: 'A', order: -9e15, createdAt: '2026-11-01T00:00:00.000Z', dueDate: '2027-01-01' }),
  ];
  test('sorts like the website: new tasks before old ones, undated last', () => {
    expect(['manual', 'dueDate', 'priority', 'title', 'newest'].map((sortBy) => ids(projectTaskOrderRules.sort(tasks, sortBy)))).toEqual([
      ['first', 'new', 'old'], ['first', 'old', 'new'], ['new', 'first', 'old'], ['first', 'old', 'new'], ['new', 'old', 'first'],
    ]);
    expect(ids(projectTaskGroupRules.build(tasks, 'status', source, false, 'title')[0].tasks)).toEqual(['first', 'old', 'new']);
  });
  test('pasted lines lose their marks and keep their order', () => {
    expect(pastedTitles('- [ ] Book room\r\n\n2. Print 3 posters\n• Call Ann\n- 5-a-side game')).toEqual(['Book room', 'Print 3 posters', 'Call Ann', '5-a-side game']);
    expect(pastedTitles(Array.from({ length: 60 }, (_, index) => `Task ${index}`).join('\n'))).toHaveLength(50);
    const added = projectTaskOrderRules.ordersForNew(3).map((order, index) => task(`new${index}`, { order }));
    expect(ids(projectTaskOrderRules.manual([...tasks, ...added].filter((entry) => entry.id !== 'first')))).toEqual(['new0', 'new1', 'new2', 'new', 'old']);
  });
  test('a place between two neighbours sorts between them', () => {
    const order = projectTaskOrderRules.between(tasks[1], tasks[0]);
    expect(ids(projectTaskOrderRules.manual([...tasks, task('held', { order })]))).toEqual(['first', 'new', 'held', 'old']);
    expect(projectTaskOrderRules.between(undefined, { order: 5, createdAt: '' })).toBeLessThan(5);
    expect(projectTaskOrderRules.between({ order: 5, createdAt: '' }, undefined)).toBeGreaterThan(5);
  });
});

describe('ProjectDashboardRules', () => {
  const tasks = [
    task('late', { dueDate: '2026-12-20', assignee: 'ana', assignees: ['ana'], priority: 'high' }), task('ok', { dueDate: '2026-12-30', assignee: 'ana', assignees: ['ana'] }), task('free'),
    task('done', { status: 'done', completedAt: '2026-12-28T12:00:00.000Z' }), task('before', { status: 'done', completedAt: '2026-12-15T12:00:00.000Z' }), task('legacy', { status: 'done' }), task('old', { archived: true }),
  ];
  const data = projectDashboardRules.build({ tasks, milestones, workflow, memberIds: ['ana', 'me'], today: TODAY });
  test('counts the tiles, weeks and people', () => {
    expect([data.open.count, data.overdue.count, data.dueThisWeek.count, data.finishedThisWeek.count, data.finishedWithoutDay]).toEqual([3, 1, 1, 1, 1]);
    expect(data.weeks.map((week) => week.count)).toEqual([0, 0, 0, 0, 0, 1, 0, 1]);
    expect(data.weeks[7]).toMatchObject({ weekStart: TODAY, weekEnd: '2027-01-03' });
    expect(data.people.map((person) => [person.userId, person.onTime.count, person.overdue.count])).toEqual([['ana', 1, 1], ['', 1, 0]]);
  });
  test('every number is the length of the list it opens', () => {
    const counts = [data.open, data.overdue, data.dueThisWeek, data.finishedThisWeek, ...data.statuses, ...data.weeks, ...data.priorities, ...data.people.flatMap((person) => [person.onTime, person.overdue])];
    counts.forEach((entry) => expect(filterIds(tasks, entry.filter)).toHaveLength(entry.count));
  });
});

describe('ProjectWorkloadRules', () => {
  test('spreads an estimate over working days and marks days over the shared hours', () => {
    const tasks = [task('a', { startDate: '2026-12-31', dueDate: '2027-01-04', estimatedTime: 18, assignee: 'ana', assignees: ['ana'] }), task('b', { dueDate: '2026-12-31', assignee: 'ana', assignees: ['ana'] }), task('free', { dueDate: TODAY }), task('undated')];
    const rows = projectWorkloadRules.rows({ tasks, memberIds: ['me', 'ana'], weeklyHours: { ana: 25 }, from: TODAY, today: TODAY });
    expect(rows.map((row) => row.userId)).toEqual(['me', 'ana', '']);
    const ana = rows[1];
    expect(ana.days.slice(3, 8).map((day) => [day.day, day.hours, day.tasks.length])).toEqual([['2026-12-31', 6, 2], ['2027-01-01', 6, 1], ['2027-01-02', 0, 0], ['2027-01-03', 0, 0], ['2027-01-04', 6, 1]]);
    expect([ana.daysOver, ana.hours, ana.capacity, ana.hasOwnHours, rows[0].hasOwnHours]).toEqual([3, 18, 50, true, false]);
    expect(rows[2].daysOver).toBe(0);
    expect(ids(projectWorkloadRules.undated(tasks))).toEqual(['undated']);
  });
  test('weekend-only work stays on its weekend', () => {
    expect(projectWorkloadRules.workDays({ startDate: '2027-01-02', dueDate: '2027-01-03' })).toEqual(['2027-01-02', '2027-01-03']);
    expect(projectWorkloadRules.workDays({ startDate: '2027-01-10', dueDate: '2027-01-04' })).toEqual(['2027-01-04']);
  });
});

describe('ProjectViewPreferenceService', () => {
  test('remembers per account and project, without the search text', async () => {
    const saved = new Map();
    const service = new ProjectViewPreferenceService({ getItem: async (key) => saved.get(key) ?? null, setItem: async (key, value) => { saved.set(key, value); } });
    const mine = { view: 'board', groupBy: 'person', sortBy: 'title', filter: { ...EMPTY_TASK_FILTER, search: 'secret', priorities: ['high'] }, folded: { 'person:ana': true } };
    await service.save('me', 'p1', mine);
    expect(await service.load('me', 'p1')).toEqual({ ...mine, filter: { ...mine.filter, search: '' } });
    expect(await service.load('ana', 'p1')).toEqual(DEFAULT_VIEW_PREFERENCES);
    saved.set('project-view:me:p2', '{broken');
    expect(await service.load('me', 'p2')).toEqual(DEFAULT_VIEW_PREFERENCES);
  });
  test('a visit to People or Files is not remembered as the view to open', () => {
    const service = new ProjectViewPreferenceService({});
    expect(['list', 'dashboard', 'workload', 'people', 'files', 'x', undefined].map((view) => service.workView(view))).toEqual(['list', 'dashboard', 'workload', null, null, null, null]);
  });
  test('links open the right view and finished groups start folded', () => {
    const service = new ProjectViewPreferenceService({});
    expect([service.viewFrom('deliverables', undefined), service.viewFrom(undefined, 'tasks'), service.viewFrom('team'), service.viewFrom('nonsense')]).toEqual(['deliverables', 'list', 'people', null]);
    expect(service.isFolded(DEFAULT_VIEW_PREFERENCES, { key: 'done', isFinished: true })).toBe(true);
    expect(service.isFolded({ ...DEFAULT_VIEW_PREFERENCES, folded: { 'status:done': false } }, { key: 'done', isFinished: true })).toBe(false);
  });
});
