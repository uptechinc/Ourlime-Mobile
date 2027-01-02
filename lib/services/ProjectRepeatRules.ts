import type { RecurrenceEndMode, RecurrenceFrequency, RecurrenceRule } from '@/lib/types/project';
import { projectInsightRules } from './ProjectInsightRules';

export const REPEAT_UNITS: { [frequency in RecurrenceFrequency]: { one: string; many: string } } = {
  daily: { one: 'day', many: 'days' }, weekly: { one: 'week', many: 'weeks' }, monthly: { one: 'month', many: 'months' }, yearly: { one: 'year', many: 'years' },
};
const MOST_INTERVAL = 365;
const MOST_TIMES = 10_000;

/** What the custom repeat form holds; the numbers are still text. */
export type RepeatDraft = { interval: string; frequency: RecurrenceFrequency; endMode: RecurrenceEndMode; endDate: string; endCount: string };

/** How a repeat is written and read, as on the website (work/pickers/RepeatPicker.tsx). */
export class ProjectRepeatRules {
  /** "Every 2 weeks, until Jan 5", or '' for a task that does not repeat. */
  public label(rule: RecurrenceRule | null | undefined): string {
    if (!rule) return '';
    const every = rule.interval > 1 ? `Every ${rule.interval} ${REPEAT_UNITS[rule.frequency].many}` : `Every ${REPEAT_UNITS[rule.frequency].one}`;
    if (rule.endMode === 'date' && rule.endDate) return `${every}, until ${projectInsightRules.shortDate(rule.endDate)}`;
    return rule.endMode === 'count' && rule.endCount ? `${every}, ${rule.endCount} ${rule.endCount === 1 ? 'time' : 'times'}` : every;
  }

  public draftOf(rule: RecurrenceRule | null | undefined, today: string = projectInsightRules.today()): RepeatDraft {
    return {
      interval: String(rule?.interval ?? 1), frequency: rule?.frequency ?? 'weekly', endMode: rule?.endMode ?? 'never',
      endDate: rule?.endDate?.slice(0, 10) || projectInsightRules.addDays(today, 30), endCount: String(rule?.endCount ?? 10),
    };
  }

  /** The repeat the form describes, or what to correct. */
  public read(draft: RepeatDraft): { rule: RecurrenceRule } | { problem: string } {
    const interval = this.whole(draft.interval);
    if (interval === null || interval > MOST_INTERVAL) return { problem: `Use a number from 1 to ${MOST_INTERVAL}.` };
    const base = { frequency: draft.frequency, interval, endMode: draft.endMode };
    if (draft.endMode === 'date') return { rule: { ...base, endDate: draft.endDate } };
    if (draft.endMode === 'never') return { rule: base };
    const endCount = this.whole(draft.endCount);
    return endCount === null || endCount > MOST_TIMES ? { problem: `The number of times can be 1 to ${MOST_TIMES.toLocaleString('en-US')}.` } : { rule: { ...base, endCount } };
  }

  private whole(text: string): number | null {
    const value = /^\d+$/.test(text.trim()) ? Number(text) : 0;
    return value >= 1 ? value : null;
  }
}

export const projectRepeatRules = new ProjectRepeatRules();
