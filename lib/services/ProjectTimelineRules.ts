import { projectInsightRules } from './ProjectInsightRules';

export type TimelineZoom = 'day' | 'week' | 'month';
/** How much one zoom shows: the days on the chart, how wide a day is, and how far an arrow moves. */
export const TIMELINE_ZOOMS: { [zoom in TimelineZoom]: { days: number; dayWidth: number; step: number; stepName: string } } = {
  day: { days: 42, dayWidth: 28, step: 7, stepName: 'One week' },
  week: { days: 84, dayWidth: 12, step: 28, stepName: 'Four weeks' },
  month: { days: 364, dayWidth: 4, step: 91, stepName: 'Three months' },
};
export type TimelineTick = { key: string; index: number; days: number };

const dayOfWeek = (key: string): number => new Date(`${key}T12:00:00`).getDay();

/** Which days the timeline shows and where its marks go. */
export class ProjectTimelineRules {
  /** The first day on the chart: a week back, moved to a Monday by week and to the first of the month by month. */
  public firstDay(zoom: TimelineZoom, today: string, offsetDays: number): string {
    const first = projectInsightRules.addDays(today, offsetDays - 7);
    if (zoom === 'day') return first;
    return zoom === 'month' ? `${first.slice(0, 7)}-01` : projectInsightRules.addDays(first, -((dayOfWeek(first) + 6) % 7));
  }

  /** One mark for each day, each week or each month. */
  public ticks(zoom: TimelineZoom, firstDay: string): TimelineTick[] {
    const { days } = TIMELINE_ZOOMS[zoom];
    const starts: TimelineTick[] = [];
    for (let index = 0; index < days; index += 1) {
      const key = projectInsightRules.addDays(firstDay, index);
      if (index === 0 || zoom === 'day' || (zoom === 'week' ? index % 7 === 0 : key.endsWith('-01'))) starts.push({ key, index, days: 0 });
    }
    return starts.map((tick, position) => ({ ...tick, days: (starts[position + 1]?.index ?? days) - tick.index }));
  }
}

export const projectTimelineRules = new ProjectTimelineRules();
