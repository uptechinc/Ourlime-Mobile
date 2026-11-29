import { describe, expect, mock, test } from 'bun:test';

let responses = [];
const requests = [];
mock.module('@/lib/firebaseConfig', () => ({ app: {}, auth: { currentUser: { uid: 'learner-1' } }, db: {}, storage: {} }));
mock.module('firebase/functions', () => ({ getFunctions: () => ({}), httpsCallable: () => async (request) => { requests.push(request); return { data: responses.shift() ?? {} }; } }));
mock.module('./NativeSessionService', () => ({ nativeSessionService: { assertOwner: () => undefined, ensure: async () => undefined } }));

const {
  assessmentAccommodationService, accommodationSummary, adjustedDateLines, assessmentModeNotice, correctionNotice, decodeStaffAccommodation, readAssessmentMode, readWholeNumber,
} = await import('./AssessmentAccommodationService.ts');

describe('AssessmentAccommodationService', () => {
  test('the learner gets adjusted dates and the mode, never a note; legacy responses decode to nothing', async () => {
    responses = [{ accommodation: { lessonId: 'l1', kind: 'assignment', adjusted: true, dueDate: '2026-01-10T12:00:00.000Z', note: 'private' }, assessmentMode: 'oral' }, {}];
    const mine = await assessmentAccommodationService.getMyAdjustments('l1');
    expect(requests.at(-1)).toEqual({ action: 'my_assessment_accommodation', lessonId: 'l1' });
    expect(mine.assessmentMode).toBe('oral');
    expect(mine.accommodation?.dueDate).toBe('2026-01-10T12:00:00.000Z');
    expect('note' in (mine.accommodation ?? {})).toBe(false);
    const legacy = await assessmentAccommodationService.getMyAdjustments('l2');
    expect(legacy).toEqual({ accommodation: null, assessmentMode: null });
  });

  test('re-scoring follows the cursor until the server says done', async () => {
    responses = [{ processed: 200, changed: 3, done: false, nextCursor: 'a200' }, { processed: 5, changed: 1, done: true, nextCursor: null }];
    const progress = [];
    const total = await assessmentAccommodationService.rescoreAll('quiz-1', (processed, changed) => progress.push([processed, changed]));
    expect(total).toEqual({ processed: 205, changed: 4 });
    expect(requests.at(-1)).toEqual({ action: 'rescore_quiz_attempts', lessonId: 'quiz-1', cursor: 'a200' });
    expect(progress).toEqual([[200, 3], [205, 4]]);
  });

  test('staff list decodes accommodations and the edit permission', async () => {
    responses = [{ kind: 'quiz', canEdit: false, assessmentMode: null, accommodations: [{ lessonId: 'q', kind: 'quiz', adjusted: true, studentId: 's1', studentName: 'Sam', quizExtraMinutes: 30, extraAttempts: 1, note: 'Staff only' }, { bad: true }] }];
    const staff = await assessmentAccommodationService.list('q');
    expect(staff.canEdit).toBe(false);
    expect(staff.accommodations).toHaveLength(1);
    expect(accommodationSummary(staff.accommodations[0])).toBe('30 extra minutes · 1 extra attempt');
    expect(decodeStaffAccommodation({ lessonId: 'q' })).toBeNull();
  });

  test('wording helpers', () => {
    expect(readAssessmentMode('exam')).toBe('submission');
    expect(assessmentModeNotice('submission')).toBeNull();
    expect(assessmentModeNotice('oral')).toContain('nothing to upload');
    expect(adjustedDateLines({ lessonId: 'q', kind: 'quiz', adjusted: true, dueDate: null, lateAcceptedUntil: null, quizClosesAt: null, maxAttempts: 3, extraAttempts: 1 })).toEqual(['3 attempts allowed for you (1 extra)']);
    expect(correctionNotice({ attemptId: 'a', attemptNumber: 1, previousPercent: 0, percent: 50, previousScore: 0, score: 1, maxScore: 2, reason: '', correctedAt: null })).toBe('Attempt 1 went from 0% to 50%.');
    expect(readWholeNumber('', 5)).toBeNull();
    expect(Number.isNaN(readWholeNumber('9', 5))).toBe(true);
  });
});
