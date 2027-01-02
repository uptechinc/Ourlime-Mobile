import { describe, expect, test } from 'bun:test';
import { projectBulkUndoRules } from './ProjectBulkUndoRules';
import { applyBulkPatch, applyTaskUpdate } from './ProjectTaskOverlay';

const NOW = '2026-12-28T10:00:00.000Z';
const task = (id, extra = {}) => ({
  id, title: id, description: '', status: 'todo', priority: 'medium', assignee: '', assignees: [], assignedToAll: false, dueDate: '', createdBy: 'me', createdAt: NOW, updatedAt: '',
  subTasks: [], comments: [], attachments: [], timeEntries: [], estimatedTime: 0, tags: [], progress: 0, ...extra,
});

describe('ProjectBulkUndoRules', () => {
  test('sends tasks that were alike back together', () => {
    const tasks = [task('one'), task('two'), task('three', { status: 'in-progress', statusId: 'review' })];
    expect(projectBulkUndoRules.undoOf(tasks, { status: 'done' }).groups).toEqual([
      { taskIds: ['one', 'two'], patch: { status: 'todo', statusId: '' } }, { taskIds: ['three'], patch: { status: 'in-progress', statusId: 'review' } },
    ]);
    expect(projectBulkUndoRules.undoOf([task('one')], { dueDate: '2027-01-01' }).groups).toEqual([{ taskIds: ['one'], patch: { dueDate: null } }]);
  });
  test('people: only what really changed goes back', () => {
    const tasks = [task('ann', { assignee: 'ann', assignees: ['ann'] }), task('bob', { assignee: 'bob', assignees: ['bob'] }), task('all', { assignedToAll: true })];
    const patch = { addAssignees: ['ann'] };
    const undo = projectBulkUndoRules.undoOf(tasks, patch);
    expect(undo.groups).toEqual([{ taskIds: ['bob'], patch: { removeAssignees: ['ann'] } }]);
    expect(undo.single).toEqual([{ taskId: 'all', updates: { assignee: '', assignees: [], assignedToAll: true } }]);
    expect(applyBulkPatch(applyBulkPatch(tasks[1], patch, NOW), undo.groups[0].patch, NOW).assignees).toEqual(['bob']);
  });
  test('one task gets back exactly the fields that were changed', () => {
    const mine = task('a', { assignee: 'me', assignees: ['me'], dueDate: '2027-01-01' });
    const updates = { status: 'done', order: 5, assignees: [], assignee: '', assignedToAll: true };
    const undo = projectBulkUndoRules.before(mine, updates);
    expect(undo).toEqual({ status: 'todo', statusId: '', order: -Date.parse(NOW), assignee: 'me', assignees: ['me'], assignedToAll: false });
    expect(applyTaskUpdate(applyTaskUpdate(mine, updates, NOW), undo, NOW)).toMatchObject({ status: 'todo', assignees: ['me'], dueDate: '2027-01-01' });
  });
});
