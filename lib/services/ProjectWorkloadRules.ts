import type { Task } from '@/lib/types/project';
import { parseDateKey } from './ProjectDateRules';
import { projectInsightRules } from './ProjectInsightRules';

export const WORKLOAD_DAYS = 14;
/** Used for someone who has not shared their hours. */
export const DEFAULT_WEEKLY_HOURS = 40;
const WORKDAYS = 5;
const LONGEST_SPAN = 3650;

/** One person on one day. A task without an estimate adds no hours, so `tasks` is always worth showing too. */
export type DayLoad = { day: string; hours: number; tasks: Task[]; capacity: number; isWeekend: boolean; isOver: boolean };
export type PersonLoad = {
  /** '' is unassigned work. */
  userId: string;
  days: DayLoad[];
  hours: number;
  capacity: number;
  hasOwnHours: boolean;
  daysOver: number;
  openTasks: number;
  overdueTasks: number;
};
export type WorkloadInput = { tasks: readonly Task[]; memberIds: readonly string[]; weeklyHours: { [userId: string]: number | undefined }; from: string; today: string };

const round = (hours: number): number => Math.round(hours * 10) / 10;

/** Two weeks of open work for each person, against the hours they have. Pure. */
export class ProjectWorkloadRules {
  public days(from: string): string[] {
    return Array.from({ length: WORKLOAD_DAYS }, (_, index) => projectInsightRules.addDays(from, index));
  }

  public isWeekend(day: string): boolean {
    const weekday = parseDateKey(day)?.getDay();
    return weekday === 0 || weekday === 6;
  }

  /** The days a task's work falls on: Monday to Friday from its start to its due date, or all of them when it covers only a weekend. */
  public workDays(task: Pick<Task, 'startDate' | 'dueDate'>): string[] {
    const due = (task.dueDate || task.startDate || '').slice(0, 10);
    if (!parseDateKey(due)) return [];
    const planned = (task.startDate || '').slice(0, 10);
    const start = parseDateKey(planned) && planned < due ? planned : due;
    const all: string[] = [];
    for (let day = start; day <= due && all.length < LONGEST_SPAN; day = projectInsightRules.addDays(day, 1)) all.push(day);
    const weekdays = all.filter((day) => !this.isWeekend(day));
    return weekdays.length > 0 ? weekdays : all;
  }

  /** Members in the given order, then anyone who left but still holds open work, then unassigned work when there is any. */
  public rows({ tasks, memberIds, weeklyHours, from, today }: WorkloadInput): PersonLoad[] {
    const open = tasks.filter((task) => task.archived !== true && projectInsightRules.isOpen(task));
    const peopleOf = (task: Task): readonly string[] => (task.assignedToAll ? memberIds : projectInsightRules.assigneesOf(task));
    const former = [...new Set(open.flatMap((task) => [...peopleOf(task)]))].filter((userId) => !memberIds.includes(userId));
    const spans = new Map(open.map((task) => [task.id, this.workDays(task)]));
    const rows = [...memberIds, ...former].map((userId) => this.row(userId, open.filter((task) => peopleOf(task).includes(userId)), spans, weeklyHours[userId], from, today));
    const nobody = open.filter((task) => peopleOf(task).length === 0);
    return nobody.length > 0 ? [...rows, this.row('', nobody, spans, 0, from, today)] : rows;
  }

  /** Open tasks without any date: they are in nobody's days. */
  public undated(tasks: readonly Task[]): Task[] {
    return tasks.filter((task) => task.archived !== true && projectInsightRules.isOpen(task) && this.workDays(task).length === 0);
  }

  private row(userId: string, tasks: Task[], spans: ReadonlyMap<string, string[]>, weekly: number | undefined, from: string, today: string): PersonLoad {
    const hasOwnHours = typeof weekly === 'number';
    const daily = (weekly ?? DEFAULT_WEEKLY_HOURS) / WORKDAYS;
    const days = this.days(from).map((day): DayLoad => {
      const onDay = tasks.filter((task) => spans.get(task.id)?.includes(day));
      const hours = round(onDay.reduce((sum, task) => sum + (task.estimatedTime > 0 ? task.estimatedTime / (spans.get(task.id)?.length ?? 1) : 0), 0));
      const isWeekend = this.isWeekend(day);
      const capacity = isWeekend ? 0 : round(daily);
      return { day, hours, tasks: onDay, capacity, isWeekend, isOver: userId !== '' && hours > capacity };
    });
    return {
      userId, days, hasOwnHours, hours: round(days.reduce((sum, day) => sum + day.hours, 0)), capacity: round(days.reduce((sum, day) => sum + day.capacity, 0)),
      daysOver: days.filter((day) => day.isOver).length, openTasks: tasks.length, overdueTasks: tasks.filter((task) => projectInsightRules.isOverdue(task, today)).length,
    };
  }
}

export const projectWorkloadRules = new ProjectWorkloadRules();
