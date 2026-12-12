type ScheduledWork = { dueDate?: string; estimatedTime?: number; status: string; archived?: boolean };

type Assignment = { assignee?: string; assignees?: readonly string[]; assignedToAll?: boolean };

export function groupProjectWorkByMember<TTask extends Assignment>(memberIds: readonly string[], tasks: readonly TTask[]): Map<string, TTask[]> {
  const grouped = new Map(memberIds.map((id): [string, TTask[]] => [id, []]));
  for (const task of tasks) {
    const assignees = task.assignedToAll ? memberIds : new Set([...(task.assignees ?? []), task.assignee]);
    for (const id of assignees) if (id) grouped.get(id)?.push(task);
  }
  return grouped;
}

export function projectCapacityPercent(dueHours: number, capacity: number): number {
  if (capacity === 0) return dueHours > 0 ? 100 : 0;
  return Math.min(100, Math.round(dueHours / capacity * 100));
}

function calendarKey(date: Date): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-');
}

export function projectAvailabilityWindow(now = new Date()): { start: string; end: string } {
  const end = new Date(now);
  end.setDate(end.getDate() + 6);
  return { start: calendarKey(now), end: calendarKey(end) };
}

export function estimatedHoursDue(tasks: readonly ScheduledWork[], window: { start: string; end: string }): number {
  return tasks.reduce((hours, task) => {
    const due = task.dueDate?.slice(0, 10);
    const estimate = task.estimatedTime;
    if (!due || due < window.start || due > window.end || task.status === 'done' || task.status === 'cancelled' || task.archived
      || typeof estimate !== 'number' || !Number.isFinite(estimate) || estimate < 0) return hours;
    return hours + estimate;
  }, 0);
}
