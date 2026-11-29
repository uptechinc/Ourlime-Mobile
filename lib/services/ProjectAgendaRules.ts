import { localDateKey, parseDateKey } from './ProjectDateRules';

export const PROJECT_AGENDA_WEEK_DAYS = 7;
export const PROJECT_AGENDA_PAGE_SIZE = 25;

export type ProjectAgendaEntry<Task> = {
  key: string;
  date: string;
  title: string;
  label: 'Task starts' | 'Task due' | 'Task starts and is due' | 'Milestone due' | 'Deliverable due';
  complete: boolean;
  task?: Task;
};

type ScheduledTask = { id: string; title: string; status: string; startDate?: string | null; dueDate?: string | null; archived?: boolean };
type ScheduledMilestone = { id: string; name: string; dueDate?: string | null; completed: boolean };
type ScheduledDeliverable = { id: string; title: string; dueDate?: string | null; status: string };

export function moveProjectAgendaDate(start: Date, days: number): Date {
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + days);
}

export function formatProjectAgendaDate(date: Date): string {
  return date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatProjectAgendaDay(value: string): string {
  const date = parseDateKey(value);
  return date ? formatProjectAgendaDate(date) : value;
}

export function groupProjectAgenda<Task>(entries: readonly ProjectAgendaEntry<Task>[]): Map<string, ProjectAgendaEntry<Task>[]> {
  const groups = new Map<string, ProjectAgendaEntry<Task>[]>();
  for (const entry of entries) {
    const group = groups.get(entry.date);
    if (group) group.push(entry);
    else groups.set(entry.date, [entry]);
  }
  return groups;
}

export function buildProjectAgenda<Task extends ScheduledTask>(
  start: Date,
  tasks: readonly Task[],
  milestones: readonly ScheduledMilestone[],
  deliverables: readonly ScheduledDeliverable[],
): ProjectAgendaEntry<Task>[] {
  const first = localDateKey(start);
  const last = localDateKey(moveProjectAgendaDate(start, PROJECT_AGENDA_WEEK_DAYS - 1));
  const entries: ProjectAgendaEntry<Task>[] = [];
  const inWeek = (date: string | null | undefined): date is string =>
    typeof date === 'string' && date >= first && date <= last && parseDateKey(date) !== null;

  for (const task of tasks) {
    if (task.archived) continue;
    const { startDate, dueDate } = task;
    const complete = task.status === 'done';
    if (inWeek(startDate)) {
      entries.push({ key: `task-start:${task.id}`, date: startDate, label: startDate === dueDate ? 'Task starts and is due' : 'Task starts', title: task.title, complete, task });
    }
    if (dueDate !== startDate && inWeek(dueDate)) {
      entries.push({ key: `task-due:${task.id}`, date: dueDate, label: 'Task due', title: task.title, complete, task });
    }
  }
  for (const milestone of milestones) {
    if (inWeek(milestone.dueDate)) {
      entries.push({ key: `milestone:${milestone.id}`, date: milestone.dueDate, label: 'Milestone due', title: milestone.name, complete: milestone.completed });
    }
  }
  for (const deliverable of deliverables) {
    if (inWeek(deliverable.dueDate)) {
      entries.push({ key: `deliverable:${deliverable.id}`, date: deliverable.dueDate, label: 'Deliverable due', title: deliverable.title, complete: deliverable.status === 'accepted' });
    }
  }
  return entries.sort((firstEntry, secondEntry) =>
    firstEntry.date.localeCompare(secondEntry.date)
    || firstEntry.title.localeCompare(secondEntry.title)
    || firstEntry.key.localeCompare(secondEntry.key));
}
