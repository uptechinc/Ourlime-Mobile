import type { Milestone, Priority, Task, WorkflowStatus } from '@/lib/types/project';
import { projectInsightRules } from './ProjectInsightRules';
import { EMPTY_TASK_FILTER, PRIORITY_NAMES, projectTaskFilterRules, type ProjectTaskFilter } from './ProjectTaskFilterRules';

/** A number and the filter that lists exactly the tasks it counts. */
export type DashboardCount = { count: number; filter: Partial<ProjectTaskFilter> };
export type DashboardPerson = { userId: string; total: number; onTime: DashboardCount; overdue: DashboardCount };
export type DashboardWeek = DashboardCount & { weekStart: string; weekEnd: string };
export type DashboardMilestone = { milestone: Milestone; done: number; total: number; percent: number; filter: Partial<ProjectTaskFilter> };
export type ProjectDashboard = {
  open: DashboardCount;
  overdue: DashboardCount;
  dueThisWeek: DashboardCount;
  finishedThisWeek: DashboardCount;
  statuses: (DashboardCount & { status: WorkflowStatus })[];
  /** Busiest first, unassigned work last (userId ''). Work for everyone counts once for each member. */
  people: DashboardPerson[];
  /** Oldest first; the last one is this week. */
  weeks: DashboardWeek[];
  /** Done, but from before finish days were kept, so they are in no week. */
  finishedWithoutDay: number;
  priorities: (DashboardCount & { priority: Priority; label: string })[];
  milestones: DashboardMilestone[];
};
export type DashboardInput = { tasks: readonly Task[]; milestones: readonly Milestone[]; workflow: readonly WorkflowStatus[]; memberIds: readonly string[]; today: string };

const WEEKS_SHOWN = 8;
const PRIORITIES: readonly Priority[] = ['urgent', 'high', 'medium', 'low'];

/** The project in numbers. Each is the length of the list its own filter gives, so a number and its list always agree. Pure. */
export class ProjectDashboardRules {
  public build({ tasks, milestones, workflow, memberIds, today }: DashboardInput): ProjectDashboard {
    const live = tasks.filter((task) => task.archived !== true);
    const open = live.filter((task) => projectInsightRules.isOpen(task));
    const count = (filter: Partial<ProjectTaskFilter>, source: readonly Task[] = live): DashboardCount => ({
      count: projectTaskFilterRules.apply(source, { ...EMPTY_TASK_FILTER, ...filter }, { workflow, today }).length, filter,
    });
    const thisWeek = projectTaskFilterRules.weekStart(today);
    const weeks = Array.from({ length: WEEKS_SHOWN }, (_, index): DashboardWeek => {
      const weekStart = projectInsightRules.addDays(thisWeek, (index + 1 - WEEKS_SHOWN) * 7);
      return { ...count({ finishedWeek: weekStart }), weekStart, weekEnd: projectInsightRules.addDays(weekStart, 6) };
    });
    return {
      open: count({ state: 'open' }),
      overdue: count({ due: 'overdue' }),
      dueThisWeek: count({ due: 'this_week', state: 'open' }),
      finishedThisWeek: weeks[weeks.length - 1],
      statuses: workflow.map((status) => ({ status, ...count({ statusIds: [status.id] }) })),
      people: this.people(open, memberIds, count),
      weeks,
      finishedWithoutDay: live.filter((task) => task.status === 'done' && !projectTaskFilterRules.finishedWeekOf(task)).length,
      priorities: PRIORITIES.map((priority) => ({ priority, label: PRIORITY_NAMES[priority], ...count({ priorities: [priority], state: 'open' }) })),
      milestones: projectInsightRules.sortMilestones(milestones).map((milestone) => ({ milestone, ...projectInsightRules.milestoneProgress(milestone.id, live), filter: { milestoneIds: [milestone.id] } })),
    };
  }

  private people(open: readonly Task[], memberIds: readonly string[], count: (filter: Partial<ProjectTaskFilter>, source?: readonly Task[]) => DashboardCount): DashboardPerson[] {
    // Someone who left can still hold open work.
    const userIds = [...new Set([...(open.some((task) => task.assignedToAll) ? memberIds : []), ...open.flatMap((task) => projectInsightRules.assigneesOf(task))])];
    const rowOf = (person: string, userId: string): DashboardPerson => {
      const onTime = count({ people: [person], state: 'open', due: 'on_time' }, open);
      const overdue = count({ people: [person], state: 'open', due: 'overdue' }, open);
      return { userId, total: onTime.count + overdue.count, onTime, overdue };
    };
    const rows = userIds.map((userId) => rowOf(userId, userId)).sort((first, second) => second.total - first.total);
    const nobody = rowOf('unassigned', '');
    return nobody.total > 0 ? [...rows, nobody] : rows;
  }
}

export const projectDashboardRules = new ProjectDashboardRules();
