import { localDateKey } from './ProjectDateRules';

export type QuickDate = { id: 'today' | 'tomorrow' | 'next_week'; label: string; value: string };
export type QuickReminder = { id: string; label: string; at: number };

const MORNING_HOUR = 9;
const EVENING_HOUR = 18;
const HOUR_MS = 60 * 60 * 1000;

const dayAfter = (now: Date, days: number, hour = 0): Date => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour);
/** Days until the coming Monday (seven when today is Monday). */
const daysToMonday = (now: Date): number => ((8 - now.getDay()) % 7) || 7;

/** The one-tap dates and reminder times, in the phone's own time. Pure. */
export class ProjectQuickDateRules {
  public dates(now: Date = new Date()): QuickDate[] {
    return [
      { id: 'today', label: 'Today', value: localDateKey(now) },
      { id: 'tomorrow', label: 'Tomorrow', value: localDateKey(dayAfter(now, 1)) },
      { id: 'next_week', label: 'Next week', value: localDateKey(dayAfter(now, daysToMonday(now))) },
    ];
  }

  /** Times still to come, soonest first; the due date's morning when the task has one. */
  public reminders(dueDate: string | null | undefined, now: Date = new Date()): QuickReminder[] {
    const evening = dayAfter(now, 0, EVENING_HOUR).getTime();
    const due = /^(\d{4})-(\d{2})-(\d{2})/.exec(dueDate ?? '');
    const dueAt = due ? new Date(Number(due[1]), Number(due[2]) - 1, Number(due[3]), MORNING_HOUR).getTime() : 0;
    const choices: QuickReminder[] = [
      { id: 'hour', label: 'In an hour', at: now.getTime() + HOUR_MS },
      ...(evening - now.getTime() > HOUR_MS ? [{ id: 'evening', label: 'This evening', at: evening }] : []),
      { id: 'tomorrow', label: 'Tomorrow morning', at: dayAfter(now, 1, MORNING_HOUR).getTime() },
      { id: 'monday', label: 'Next Monday', at: dayAfter(now, daysToMonday(now), MORNING_HOUR).getTime() },
    ];
    const isNew = dueAt > now.getTime() && !choices.some((choice) => choice.at === dueAt);
    return (isNew ? [...choices, { id: 'due', label: 'On the due date', at: dueAt }] : choices)
      .filter((choice, index, all) => all.findIndex((other) => other.at === choice.at) === index)
      .sort((first, second) => first.at - second.at);
  }

  /** "Today, 6:00 PM", "Tomorrow, 9:00 AM", "Mon, Jan 4, 9:00 AM". */
  public timeLabel(at: number, now: Date = new Date()): string {
    const date = new Date(at);
    const key = localDateKey(date);
    const day = key === localDateKey(now) ? 'Today' : key === localDateKey(dayAfter(now, 1)) ? 'Tomorrow'
      : date.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
    return `${day}, ${date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
  }
}

export const projectQuickDateRules = new ProjectQuickDateRules();
