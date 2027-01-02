import { describe, expect, test } from 'bun:test';
import { projectRepeatRules } from './ProjectRepeatRules';
import { projectTimelineRules, TIMELINE_ZOOMS } from './ProjectTimelineRules';

const year = new Date().getFullYear();

describe('ProjectRepeatRules', () => {
  test('says how often and until when', () => {
    expect(projectRepeatRules.label(null)).toBe('');
    expect(projectRepeatRules.label({ frequency: 'weekly', interval: 2, endMode: 'never' })).toBe('Every 2 weeks');
    expect(projectRepeatRules.label({ frequency: 'weekly', interval: 1, endMode: 'date', endDate: `${year}-01-05` })).toBe('Every week, until Jan 5');
    expect(projectRepeatRules.label({ frequency: 'monthly', interval: 3, endMode: 'count', endCount: 10 })).toBe('Every 3 months, 10 times');
  });
  test('reads only what the form shows and refuses numbers the server would refuse', () => {
    const draft = projectRepeatRules.draftOf(null, '2027-01-02');
    expect(draft).toEqual({ interval: '1', frequency: 'weekly', endMode: 'never', endDate: '2027-02-01', endCount: '10' });
    expect(projectRepeatRules.read(draft)).toEqual({ rule: { frequency: 'weekly', interval: 1, endMode: 'never' } });
    expect(projectRepeatRules.read({ ...draft, interval: '3', endMode: 'date' })).toEqual({ rule: { frequency: 'weekly', interval: 3, endMode: 'date', endDate: '2027-02-01' } });
    expect(projectRepeatRules.read({ ...draft, endMode: 'count', endCount: '4' })).toEqual({ rule: { frequency: 'weekly', interval: 1, endMode: 'count', endCount: 4 } });
    for (const interval of ['', '0', '366', '1.5', '-2']) expect('problem' in projectRepeatRules.read({ ...draft, interval })).toBe(true);
    expect('problem' in projectRepeatRules.read({ ...draft, endMode: 'count', endCount: '10001' })).toBe(true);
  });
});

describe('ProjectTimelineRules', () => {
  test('starts on a Monday by week and on the first by month', () => {
    expect(projectTimelineRules.firstDay('day', '2027-01-20', 0)).toBe('2027-01-13');
    expect(projectTimelineRules.firstDay('week', '2027-01-20', 0)).toBe('2027-01-11');
    expect(projectTimelineRules.firstDay('month', '2027-01-20', 91)).toBe('2027-04-01');
  });
  test('the marks fill the chart exactly', () => {
    for (const zoom of ['day', 'week', 'month']) {
      const ticks = projectTimelineRules.ticks(zoom, '2027-02-01');
      expect(ticks.reduce((total, tick) => total + tick.days, 0)).toBe(TIMELINE_ZOOMS[zoom].days);
    }
    expect(projectTimelineRules.ticks('month', '2027-02-01').slice(0, 3).map(({ key, days }) => [key, days])).toEqual([['2027-02-01', 28], ['2027-03-01', 31], ['2027-04-01', 30]]);
  });
});
