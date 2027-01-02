import { statusOfTask } from '@/lib/types/projectWork';
import type { Milestone, Priority, QuickTaskInput, Task, TeamMember, WorkflowStatus } from '@/lib/types/project';
import { projectInsightRules } from './ProjectInsightRules';
import { PRIORITY_NAMES, type ProjectTaskFilter } from './ProjectTaskFilterRules';
import { projectTaskOrderRules, type TaskSortBy } from './ProjectTaskOrderRules';

export type TaskGroupBy = 'status' | 'person' | 'priority' | 'due' | 'milestone';
export const TASK_GROUPINGS: readonly { value: TaskGroupBy; label: string }[] = [
  { value: 'status', label: 'Status' }, { value: 'person', label: 'Person' }, { value: 'priority', label: 'Priority' }, { value: 'due', label: 'Due date' }, { value: 'milestone', label: 'Milestone' },
];

/** What a new task gets from the place it is added in. */
export type TaskPlace = Omit<QuickTaskInput, 'title' | 'subTasks'>;
export type TaskGroupMark =
  | { kind: 'status'; status: WorkflowStatus } | { kind: 'person'; person: TeamMember } | { kind: 'everyone' } | { kind: 'nobody' }
  | { kind: 'priority'; priority: Priority } | { kind: 'due' } | { kind: 'milestone' };

export type TaskGroup = {
  /** Unique in one way of grouping. */
  key: string;
  label: string;
  mark: TaskGroupMark;
  tasks: Task[];
  /** Null when no new task can go here. */
  place: TaskPlace | null;
  /** Finished work starts folded. */
  isFinished: boolean;
};
export type TaskGroupSource = {
  workflow: readonly WorkflowStatus[];
  /** Accepted members. */
  members: readonly TeamMember[];
  /** People who were invited and have not answered yet; they can already have tasks. */
  invited?: readonly TeamMember[];
  milestones: readonly Milestone[];
  currentUserId: string;
  canAssignOthers: boolean;
  today: string;
};
type GroupShape = Omit<TaskGroup, 'tasks'>;

const PRIORITIES: readonly Priority[] = ['urgent', 'high', 'medium', 'low'];
const NEXT_DAYS = 7;

/** Splits tasks into the list's groups and the board's columns, and says what a task added there starts with. Pure. */
export class ProjectTaskGroupRules {
  /** Groups in display order. Empty ones are left out, except open statuses (all of them with `keepEmpty`, for the board). */
  public build(tasks: readonly Task[], groupBy: TaskGroupBy, source: TaskGroupSource, keepEmpty = false, sortBy: TaskSortBy = 'default'): TaskGroup[] {
    const filled = new Map<string, Task[]>();
    const sorted = sortBy === 'default' ? this.ordered(tasks) : projectTaskOrderRules.sort(tasks, sortBy);
    // A group that holds both kinds shows the open work first.
    const inOrder = this.isMixed(groupBy) ? [...sorted.filter((task) => projectInsightRules.isOpen(task)), ...sorted.filter((task) => !projectInsightRules.isOpen(task))] : sorted;
    inOrder.forEach((task) => this.keysOf(task, groupBy, source).forEach((key) => {
      const group = filled.get(key);
      if (group) group.push(task); else filled.set(key, [task]);
    }));
    const shapes = this.shapes(groupBy, source);
    const known = new Set(shapes.map((shape) => shape.key));
    // Someone who left, or a deleted milestone, still has tasks: they must not disappear.
    const others = [...filled.keys()].filter((key) => !known.has(key)).map((key): GroupShape => ({
      key, label: groupBy === 'milestone' ? 'Deleted milestone' : 'Former member', mark: { kind: groupBy === 'milestone' ? 'milestone' : 'nobody' }, place: null, isFinished: false,
    }));
    return [...shapes, ...others]
      .map((shape) => ({ ...shape, tasks: filled.get(shape.key) ?? [] }))
      .filter((group) => group.tasks.length > 0 || (group.mark.kind === 'status' && (keepEmpty || !group.isFinished)));
  }

  /** True when a group can hold open and finished tasks together. */
  public isMixed(groupBy: TaskGroupBy): boolean {
    return groupBy !== 'status' && groupBy !== 'due';
  }

  /** What a new task starts with: what its group says, and what the filter that is on needs to still show it. The group wins. */
  public placeFor(group: TaskPlace, filter: ProjectTaskFilter, source: TaskGroupSource): TaskPlace {
    const { status, statusId, assignee, assignees, ...rest } = this.placeFromFilter(filter, source);
    return {
      ...rest,
      // A status or a person is several fields: half of each would be neither.
      ...(group.status || !status ? {} : { status, ...(statusId ? { statusId } : {}) }),
      ...(group.assignee || group.assignedToAll || !assignee ? {} : { assignee, assignees }),
      ...group,
    };
  }

  private placeFromFilter(filter: ProjectTaskFilter, source: TaskGroupSource): TaskPlace {
    // Only a list that says one clear thing tells what a new task should have.
    const only = <TValue extends string>(values: readonly TValue[]): TValue | null => (values.length === 1 ? values[0] : null);
    const status = source.workflow.find((entry) => entry.id === only(filter.statusIds));
    const [priority, milestoneId, person, tag] = [only(filter.priorities), only(filter.milestoneIds), only(filter.people), only(filter.tags)];
    return {
      ...(status ? projectInsightRules.statusChange(source.workflow, status) : {}),
      ...(priority ? { priority } : {}),
      ...(tag ? { tags: [tag] } : {}),
      ...(milestoneId && milestoneId !== 'none' ? { milestoneId } : {}),
      ...(person && person !== 'unassigned' && (source.canAssignOthers || person === source.currentUserId) ? { assignee: person, assignees: [person] } : {}),
      ...(filter.due === 'today' || filter.due === 'this_week' ? { dueDate: source.today } : {}),
    };
  }

  /** Cards someone placed first, in their order; the rest by date, priority and title. */
  private ordered(tasks: readonly Task[]): Task[] {
    const position = (task: Task): number => task.order ?? Number.POSITIVE_INFINITY;
    return projectInsightRules.sortTasks(tasks).sort((first, second) => (position(first) === position(second) ? 0 : position(first) - position(second)));
  }

  private keysOf(task: Task, groupBy: TaskGroupBy, source: TaskGroupSource): string[] {
    if (groupBy === 'status') return [statusOfTask(source.workflow, task).id];
    if (groupBy === 'priority') return [task.priority];
    if (groupBy === 'milestone') return [task.milestoneId || 'none'];
    if (groupBy === 'due') return [this.dueKey(task, source.today)];
    if (task.assignedToAll) return ['everyone'];
    const assignees = projectInsightRules.assigneesOf(task);
    return assignees.length > 0 ? assignees : ['nobody'];
  }

  private dueKey(task: Task, today: string): string {
    if (!projectInsightRules.isOpen(task)) return 'finished';
    const due = (task.dueDate || '').slice(0, 10);
    if (!due) return 'no_date';
    if (due < today) return 'overdue';
    if (due === today) return 'today';
    return due <= projectInsightRules.addDays(today, NEXT_DAYS) ? 'week' : 'later';
  }

  private shapes(groupBy: TaskGroupBy, source: TaskGroupSource): GroupShape[] {
    if (groupBy === 'status') return source.workflow.map((status) => ({
      key: status.id, label: status.name, mark: { kind: 'status', status }, place: projectInsightRules.statusChange(source.workflow, status), isFinished: status.category === 'done' || status.category === 'cancelled',
    }));
    if (groupBy === 'priority') return PRIORITIES.map((priority) => ({ key: priority, label: PRIORITY_NAMES[priority], mark: { kind: 'priority', priority }, place: { priority }, isFinished: false }));
    if (groupBy === 'milestone') return [
      ...projectInsightRules.sortMilestones(source.milestones).map((milestone): GroupShape => ({ key: milestone.id, label: milestone.name, mark: { kind: 'milestone' }, place: { milestoneId: milestone.id }, isFinished: false })),
      { key: 'none', label: 'No milestone', mark: { kind: 'milestone' }, place: {}, isFinished: false },
    ];
    return groupBy === 'due' ? this.dueShapes(source.today) : this.peopleShapes(source);
  }

  private dueShapes(today: string): GroupShape[] {
    const shape = (key: string, label: string, dueDate: string | null, isFinished = false): GroupShape => ({ key, label, mark: { kind: 'due' }, place: dueDate === null ? null : { dueDate }, isFinished });
    return [
      shape('overdue', 'Overdue', null), shape('today', 'Today', today), shape('week', 'Next 7 days', projectInsightRules.addDays(today, 1)),
      shape('later', 'Later', projectInsightRules.addDays(today, NEXT_DAYS + 1)), shape('no_date', 'No date', ''), shape('finished', 'Finished', null, true),
    ];
  }

  /** The person looking first, then everyone else by name. */
  private peopleShapes({ members, invited = [], currentUserId, canAssignOthers }: TaskGroupSource): GroupShape[] {
    const sorted = [...members].sort((first, second) => Number(second.id === currentUserId) - Number(first.id === currentUserId) || first.name.localeCompare(second.name));
    return [
      ...sorted.map((person): GroupShape => ({
        key: person.id, label: person.id === currentUserId ? 'Me' : person.name, mark: { kind: 'person', person }, isFinished: false,
        place: canAssignOthers || person.id === currentUserId ? { assignee: person.id, assignees: [person.id] } : null,
      })),
      ...[...invited].sort((first, second) => first.name.localeCompare(second.name)).map((person): GroupShape => ({
        key: person.id, label: `${person.name} (invited)`, mark: { kind: 'person', person }, isFinished: false, place: canAssignOthers ? { assignee: person.id, assignees: [person.id] } : null,
      })),
      { key: 'everyone', label: 'Everyone', mark: { kind: 'everyone' }, place: canAssignOthers ? { assignedToAll: true } : null, isFinished: false },
      // A quick task nobody was picked for goes to the project's usual person, so it would not stay in this group.
      { key: 'nobody', label: 'Unassigned', mark: { kind: 'nobody' }, place: null, isFinished: false },
    ];
  }
}

export const projectTaskGroupRules = new ProjectTaskGroupRules();
