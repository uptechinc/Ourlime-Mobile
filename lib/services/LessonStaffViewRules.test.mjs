import { describe, expect, test } from 'bun:test';

const {
  earlyLessonMode, fileOpenErrorMessage, heldBodyAction, mediaLinkAction, heldResourceDisplay, heldResourceLabel, isAdministratorRecord, isStaffPreviewClaims, lessonStaffView, readAssistantCohortIds,
  staffEarlyBanner, staffPreviewEarlyBanner,
} = await import('./LessonStaffViewRules.ts');

const base = { userId: 'u1', instructorId: 'owner', admin: false, assistantCohortIds: [], staffPreview: false };

describe('lesson staff view', () => {
  test('owner, administrator and assistant of any class are staff; everyone else is a learner', () => {
    expect(lessonStaffView({ ...base, userId: 'owner' })).toEqual({ role: 'owner', staff: true, staffPreview: false });
    expect(lessonStaffView({ ...base, admin: true }).role).toBe('admin');
    expect(lessonStaffView({ ...base, assistantCohortIds: ['k1'] }).role).toBe('assistant');
    expect(lessonStaffView(base).staff).toBe(false);
    expect(lessonStaffView({ ...base, userId: undefined, admin: true }).staff).toBe(false);
  });

  test('early modes', () => {
    expect(earlyLessonMode(lessonStaffView({ ...base, admin: true }), false)).toBe('staff_early');
    expect(earlyLessonMode(lessonStaffView({ ...base, admin: true, staffPreview: true }), false)).toBe('preview_blocked');
    expect(earlyLessonMode(lessonStaffView(base), false)).toBe('locked');
    expect(earlyLessonMode(lessonStaffView(base), true)).toBe('open');
  });

  test('held bodies: staff preview reads through the read-only preview action; learners never get an unopened body', () => {
    expect(heldBodyAction(lessonStaffView({ ...base, admin: true }), false)).toBe('lesson_body');
    expect(heldBodyAction(lessonStaffView({ ...base, admin: true, staffPreview: true }), false)).toBe('lesson_body_preview');
    expect(heldBodyAction(lessonStaffView({ ...base, userId: 'owner', staffPreview: true }), true)).toBe('lesson_body_preview');
    expect(heldBodyAction(lessonStaffView({ ...base, staffPreview: true }), false)).toBeNull();
    expect(heldBodyAction(lessonStaffView(base), false)).toBeNull();
    expect(heldBodyAction(lessonStaffView(base), true)).toBe('lesson_body');
    expect(staffPreviewEarlyBanner(new Date('2026-12-01T09:00:00Z'), 'en-GB')).toMatch(/Staff preview: nothing you do here is saved\.$/);
  });

  test('file links: staff in a staff preview session sign through media_link_preview; the open-error message says why', () => {
    expect(mediaLinkAction(lessonStaffView({ ...base, admin: true, staffPreview: true }))).toBe('media_link_preview');
    expect(mediaLinkAction(lessonStaffView({ ...base, userId: 'owner', staffPreview: true }))).toBe('media_link_preview');
    expect(mediaLinkAction(lessonStaffView({ ...base, assistantCohortIds: ['k1'], staffPreview: true }))).toBe('media_link_preview');
    expect(mediaLinkAction(lessonStaffView({ ...base, staffPreview: true }))).toBe('media_link');
    expect(mediaLinkAction(lessonStaffView({ ...base, admin: true }))).toBe('media_link');
    expect(mediaLinkAction(lessonStaffView(base))).toBe('media_link');
    expect(fileOpenErrorMessage(lessonStaffView({ ...base, admin: true, staffPreview: true }))).toMatch(/staff preview/i);
    expect(fileOpenErrorMessage(lessonStaffView(base))).toBe('This file could not be opened on this device.');
  });

  test('records and claims', () => {
    expect(isAdministratorRecord({ role: 'admin' })).toBe(true);
    expect(isAdministratorRecord({ accountType: 'admin' })).toBe(true);
    expect(isAdministratorRecord({ role: 'moderator' })).toBe(false);
    expect(readAssistantCohortIds({ userId: 'u1', cohortIds: ['a', 'a', 5] }, 'u1')).toEqual(['a']);
    expect(readAssistantCohortIds({ userId: 'u2', cohortIds: ['a'] }, 'u1')).toEqual([]);
    expect(isStaffPreviewClaims({ previewPage: 'elearning' })).toBe(true);
    expect(isStaffPreviewClaims({})).toBe(false);
    expect(staffEarlyBanner(new Date('2026-12-01T09:00:00Z'), 'en-GB')).toMatch(/^Not open to learners until 1 Dec 2026/);
  });

  test('held resources', () => {
    const heldUntil = '2026-12-01T09:00:00.000Z';
    const at = Date.parse(heldUntil);
    expect(heldResourceDisplay({}, false, 0)).toBe('link');
    expect(heldResourceDisplay({ releaseHeld: true, heldUntil }, false, at - 1)).toBe('held');
    expect(heldResourceDisplay({ releaseHeld: true, heldUntil }, true, at - 1)).toBe('server');
    expect(heldResourceDisplay({ releaseHeld: true, heldUntil }, false, at)).toBe('server');
    expect(heldResourceLabel({ heldUntil }, 'en-GB')).toMatch(/^Opens 1 Dec 2026/);
    expect(heldResourceLabel({})).toBe('Opens with its lesson');
  });
});
