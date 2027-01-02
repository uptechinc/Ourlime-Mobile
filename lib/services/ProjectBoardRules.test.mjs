import { describe, expect, test } from 'bun:test';
import { projectBoardRules } from './ProjectBoardRules';
import { projectTaskGroupRules } from './ProjectTaskGroupRules';
import { applyTaskUpdate } from './ProjectTaskOverlay';
import { DEFAULT_WORKFLOW } from '@/lib/types/projectWork';

const NOW = '2027-01-02T10:00:00.000Z';
const task = (id, day, extra = {}) => ({
  id, title: id, description: '', status: 'todo', priority: 'medium', assignee: '', assignees: [], assignedToAll: false, dueDate: '', createdBy: 'me', createdAt: `2026-12-${day}T00:00:00.000Z`, updatedAt: '',
  subTasks: [], comments: [], attachments: [], timeEntries: [], estimatedTime: 0, tags: [], progress: 0, ...extra,
});
const source = { workflow: DEFAULT_WORKFLOW, members: [{ id: 'me', name: 'Me' }, { id: 'ana', name: 'Ana' }], milestones: [], currentUserId: 'me', canAssignOthers: true, today: '2027-01-02' };
const board = (tasks, groupBy) => projectTaskGroupRules.build(tasks, groupBy, source, true, 'manual');
const column = (groups, key) => groups.find((group) => group.key === key);
const dropped = (tasks, groupBy, id, from, to, index) => {
  const groups = board(tasks, groupBy);
  const held = tasks.find((entry) => entry.id === id);
  const updates = projectBoardRules.drop(held, column(groups, from), column(groups, to), index);
  return updates ? column(board(tasks.map((entry) => (entry.id === id ? applyTaskUpdate(entry, updates, NOW) : entry)), groupBy), to).tasks.map((entry) => entry.id) : null;
};

describe('ProjectBoardRules', () => {
  const tasks = [task('c', '20'), task('b', '15'), task('a', '10'), task('x', '12', { status: 'in-progress' })];
  test('a card lands exactly where it is dropped, in its column or in another', () => {
    expect(column(board(tasks, 'status'), 'todo').tasks.map((entry) => entry.id)).toEqual(['c', 'b', 'a']);
    expect(dropped(tasks, 'status', 'a', 'todo', 'todo', 0)).toEqual(['a', 'c', 'b']);
    expect(dropped(tasks, 'status', 'a', 'todo', 'todo', 1)).toEqual(['c', 'a', 'b']);
    expect(dropped(tasks, 'status', 'c', 'todo', 'todo', 2)).toEqual(['b', 'a', 'c']);
    expect(dropped(tasks, 'status', 'x', 'in-progress', 'todo', 1)).toEqual(['c', 'x', 'b', 'a']);
    expect(dropped(tasks, 'status', 'b', 'todo', 'todo', 1)).toBeNull();
  });
  test('moving between people keeps the others on the task', () => {
    const shared = [task('s', '20', { assignee: 'me', assignees: ['me', 'zoe'] }), task('t', '10', { assignee: 'ana', assignees: ['ana'] }), task('n', '11')];
    const groups = board(shared, 'person');
    expect(projectBoardRules.move(shared[0], column(groups, 'me'), column(groups, 'ana'))).toEqual({ assignee: 'zoe', assignees: ['zoe', 'ana'], assignedToAll: false });
    expect(projectBoardRules.move(shared[0], column(groups, 'me'), column(groups, 'nobody'))).toEqual({ assignee: '', assignees: [], assignedToAll: false });
  });
  test('dates: a start after the new due date moves along, and finished or overdue columns take nothing', () => {
    const dated = [task('late', '10', { dueDate: '2026-12-31' }), task('now', '11', { dueDate: '2027-01-02' }), task('far', '12', { startDate: '2027-02-01', dueDate: '2027-02-10' }), task('done', '13', { status: 'done' })];
    const groups = board(dated, 'due');
    expect(projectBoardRules.move(dated[2], column(groups, 'later'), column(groups, 'today'))).toEqual({ dueDate: '2027-01-02', startDate: '2027-01-02' });
    expect(projectBoardRules.move(dated[1], column(groups, 'today'), column(groups, 'overdue'))).toBeNull();
    expect(projectBoardRules.move(dated[3], column(groups, 'finished'), column(groups, 'today'))).toBeNull();
  });
});
