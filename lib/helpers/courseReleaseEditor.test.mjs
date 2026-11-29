import { describe, expect, test } from 'bun:test';

const { releaseErrorsByKey, releaseFieldNote, releaseSchedule } = await import('./courseReleaseEditor.ts');
const { courseReleaseProblem, draftLessonOpensAt, releaseDeadlineProblem, sameDraftContent } = await import('../types/courseDraft.ts');

const now = Date.parse('2026-11-27T12:00:00.000Z');
const day = 24 * 60 * 60 * 1000;
const iso = (time) => new Date(time).toISOString();
const lesson = (key, availableFrom) => ({ key, title: `Lesson ${key}`, kind: 'text', content: 'x', transcript: '', duration: '', fileId: null, availableFrom });
const module = (key, availableFrom, lessons) => ({ key, title: `Module ${key}`, description: '', availableFrom, lessons });

describe('course release times (app wizard)', () => {
  test('a recent past time is allowed; unreadable and out-of-range times are refused', () => {
    expect(courseReleaseProblem(iso(now - 30 * day), now)).toBeNull();
    expect(courseReleaseProblem(null, now)).toBeNull();
    expect(courseReleaseProblem('next tuesday', now)).toBe('Choose when this content opens, or clear the time.');
    expect(courseReleaseProblem(iso(now + 6 * 366 * day), now)).toBe('Choose an opening time within the next five years.');
    expect(courseReleaseProblem(iso(now - 400 * day), now)).toBe('Choose a recent or future opening time, or clear it.');
  });

  test('errors are keyed by module or lesson key', () => {
    const errors = releaseErrorsByKey([module('m1', iso(now + 6 * 366 * day), [lesson('l1', 'bad'), lesson('l2', null)])], now);
    expect([...errors.keys()].sort()).toEqual(['l1', 'm1']);
  });

  test('a lesson opens at the later of its own and its module time, and the field says so', () => {
    expect(draftLessonOpensAt({ availableFrom: iso(now + 2 * day) }, { availableFrom: iso(now + day) })).toBe(now + 2 * day);
    expect(releaseFieldNote('lesson', iso(now + day), iso(now + 2 * day), now)).toContain('with its module');
    expect(releaseFieldNote('lesson', null, null, now)).toBe('Opens with its module.');
    expect(releaseFieldNote('module', iso(now - day), null, now)).toContain('as soon as the course is published');
  });

  test('the publish review lists scheduled items soonest first', () => {
    const schedule = releaseSchedule([module('m1', iso(now + 2 * day), [lesson('l1', iso(now + day))]), module('m2', null, [lesson('l2', iso(now + 3 * day)), lesson('l3', null)])], now);
    expect(schedule.map((entry) => [entry.id, entry.opensAt, entry.followsModule])).toEqual([['m1', now + 2 * day, false], ['l1', now + 2 * day, true], ['l2', now + 3 * day, false]]);
  });

  test('deadlines at or before the opening are flagged', () => {
    expect(releaseDeadlineProblem('assignment', now + day, now)).toContain('due before it opens');
    expect(releaseDeadlineProblem('quiz', now + day, now + 2 * day)).toBeNull();
  });

  test('a cleared (null) release time equals a stored draft without one', () => {
    const base = { course: { title: 't' }, files: [], thumbnail: null };
    const sent = { ...base, modules: [{ id: 'm', title: 'M', description: '', availableFrom: null, lessons: [] }] };
    const stored = { ...base, modules: [{ id: 'm', title: 'M', description: '', lessons: [] }] };
    expect(sameDraftContent(sent, stored)).toBe(true);
    expect(sameDraftContent({ ...sent, modules: [{ ...sent.modules[0], availableFrom: iso(now) }] }, stored)).toBe(false);
  });
});
