import type { Task, TaskFieldUpdate } from '@/lib/types/project';
import { projectInsightRules } from './ProjectInsightRules';
import type { TaskGroup } from './ProjectTaskGroupRules';
import { projectTaskOrderRules } from './ProjectTaskOrderRules';

/** What dropping a card in a board column means (website ProjectBoardRules and ProjectTaskGroupRules.move). Pure. */
export class ProjectBoardRules {
  /** The change that takes a task from one column to another; null when it cannot go there. */
  public move(task: Task, from: TaskGroup, to: TaskGroup): TaskFieldUpdate | null {
    if (to.mark.kind === 'nobody') return to.key === 'nobody' ? { assignee: '', assignees: [], assignedToAll: false } : null;
    if (!to.place) return null;
    if (to.mark.kind === 'due') {
      // A finished task is under Finished whatever its date, so a new date would not take it out of there.
      if (from.isFinished) return null;
      const dueDate = to.place.dueDate ?? '';
      return dueDate && task.startDate && task.startDate.slice(0, 10) > dueDate ? { dueDate, startDate: dueDate } : { dueDate };
    }
    if (to.mark.kind === 'milestone') return { milestoneId: to.place.milestoneId ?? '' };
    if (to.mark.kind === 'priority') return { priority: to.mark.priority };
    if (to.mark.kind === 'everyone') return { assignee: '', assignees: [], assignedToAll: true };
    if (to.mark.kind === 'person') {
      const leaving = from.mark.kind === 'person' ? from.mark.person.id : '';
      const staying = (task.assignedToAll ? [] : projectInsightRules.assigneesOf(task)).filter((userId) => userId !== leaving);
      const assignees = [...new Set([...staying, to.mark.person.id])];
      return { assignee: assignees[0], assignees, assignedToAll: false };
    }
    return { status: to.place.status, statusId: to.place.statusId ?? '' };
  }

  /** The board order for a task at a place among the column's other cards; null when it stands where it was. */
  public orderAt(column: TaskGroup, task: Task, index: number): number | null {
    const others = column.tasks.filter((entry) => entry.id !== task.id);
    const from = column.tasks.findIndex((entry) => entry.id === task.id);
    if (from >= 0 && from === index) return null;
    // Open and finished work never mix in a column, so only cards of the same kind are neighbours.
    const isOpen = projectInsightRules.isOpen(task);
    const isMixed = others.some(projectInsightRules.isOpen) && others.some((entry) => !projectInsightRules.isOpen(entry));
    const isNeighbour = (entry: Task): boolean => !isMixed || projectInsightRules.isOpen(entry) === isOpen;
    return projectTaskOrderRules.between(others.slice(0, index).filter(isNeighbour).pop(), others.slice(index).find(isNeighbour));
  }

  /** Everything one drop changes; null when nothing does. */
  public drop(task: Task, from: TaskGroup, to: TaskGroup, index: number): TaskFieldUpdate | null {
    const order = this.orderAt(to, task, index);
    if (from.key === to.key) return order === null ? null : { order };
    const updates = this.move(task, from, to);
    return updates ? { ...updates, ...(order === null ? {} : { order }) } : null;
  }
}

export const projectBoardRules = new ProjectBoardRules();
