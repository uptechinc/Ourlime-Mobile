import { beforeEach, describe, expect, mock, test } from 'bun:test';

const auth = { currentUser: { uid: 'user-1' } };
let callableResponse = {};
let callableError = null;
const requests = [];

// The same exports as the other service tests' mock, so the files can run together.
mock.module('@/lib/firebaseConfig', () => ({ app: { options: { storageBucket: 'demo.appspot.com' } }, auth, db: {}, storage: {} }));
mock.module('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: () => async (request) => {
    requests.push(request);
    if (callableError) throw callableError;
    return { data: callableResponse };
  },
}));
let sessionOwner = null;
mock.module('./NativeSessionService', () => ({ nativeSessionService: {
  assertOwner: (userId) => { if (sessionOwner && sessionOwner !== userId) throw new Error('Your account changed.'); },
  ensure: async () => undefined,
} }));

const { courseMediaLinkService, isReusableLink, isStorageDownloadUrl, LINK_RENEW_MARGIN_MS } = await import('./CourseMediaLinkService.ts');

const stored = 'https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/courseFiles%2Fc1%2Ft%2Fclip.mp4?alt=media&token=permanent';
const later = () => new Date(Date.now() + 15 * 60 * 1000).toISOString();

beforeEach(() => {
  auth.currentUser = { uid: 'user-1' };
  callableResponse = {};
  callableError = null;
  requests.length = 0;
  sessionOwner = null;
});

describe('CourseMediaLinkService', () => {
  test('app storage links are exchanged and external links keep their URL', async () => {
    expect(isStorageDownloadUrl(stored)).toBe(true);
    expect(isStorageDownloadUrl('https://storage.googleapis.com/demo.appspot.com/courseFiles/c1/t/clip.mp4?generation=123', 'demo.appspot.com')).toBe(true);
    expect(isStorageDownloadUrl('https://www.youtube.com/watch?v=abc')).toBe(false);
    expect(await courseMediaLinkService.openableUrl({ kind: 'lesson', lessonId: 'external' }, 'https://www.youtube.com/watch?v=abc')).toBe('https://www.youtube.com/watch?v=abc');
    expect(requests.length).toBe(0);
  });

  test('asks the server for a signed link (media_link) and reuses it until shortly before it expires', async () => {
    callableResponse = { url: 'https://signed.example/clip', expiresAt: later(), signed: true, name: 'clip' };
    expect(await courseMediaLinkService.openableUrl({ kind: 'lesson', lessonId: 'l1' }, stored)).toBe('https://signed.example/clip');
    expect(requests[0]).toEqual({ action: 'media_link', kind: 'lesson', lessonId: 'l1' });
    expect(await courseMediaLinkService.openableUrl({ kind: 'lesson', lessonId: 'l1' }, stored)).toBe('https://signed.example/clip');
    expect(requests.length).toBe(1);
    // Another account on the same phone gets its own access check.
    auth.currentUser = { uid: 'user-2' };
    await courseMediaLinkService.openableUrl({ kind: 'lesson', lessonId: 'l1' }, stored);
    expect(requests.length).toBe(2);
  });

  test('requires a successful authorization response for storage links', async () => {
    const request = { kind: 'submission_file', submissionId: 's1', index: 0 };
    callableError = Object.assign(new Error('permission-denied'), { code: 'functions/permission-denied' });
    await expect(courseMediaLinkService.openableUrl(request, stored)).rejects.toThrow('permission-denied');
    callableError = Object.assign(new Error('unavailable'), { code: 'functions/unavailable' });
    await expect(courseMediaLinkService.openableUrl(request, stored)).rejects.toThrow('unavailable');
    auth.currentUser = null;
    await expect(courseMediaLinkService.openableUrl(request, stored)).rejects.toThrow('Sign in');
    expect(requests.length).toBe(2);
  });

  test('rechecks a changed URL and uses legacy links returned by the server on retry', async () => {
    const request = { kind: 'lesson', lessonId: 'replacement' };
    callableResponse = { url: 'https://signed.example/clip', expiresAt: later(), signed: true };
    await courseMediaLinkService.openableUrl(request, stored);

    const legacy = stored.replace('courseFiles%2Fc1%2Ft%2F', 'course-files%2F');
    callableResponse = { url: legacy, expiresAt: null, signed: false };
    expect(await courseMediaLinkService.openableUrl(request, legacy)).toBe(legacy);
    expect(await courseMediaLinkService.openableUrl(request, legacy, true)).toBe(legacy);
    expect(requests.length).toBe(3);
  });

  test('playback retries request a fresh authorized link and refuse a permanent-link fallback', async () => {
    const request = { kind: 'lesson', lessonId: 'retry' };
    callableResponse = { url: 'https://signed.example/old', expiresAt: later(), signed: true };
    await courseMediaLinkService.openableUrl(request, stored);
    callableResponse = { url: 'https://signed.example/new', expiresAt: later(), signed: true };
    expect(await courseMediaLinkService.openableUrl(request, stored, true)).toBe('https://signed.example/new');
    expect(requests.length).toBe(2);
    callableError = Object.assign(new Error('permission-denied'), { code: 'functions/permission-denied' });
    await expect(courseMediaLinkService.openableUrl(request, stored, true)).rejects.toThrow('permission-denied');
    auth.currentUser = null;
    await expect(courseMediaLinkService.openableUrl(request, stored, true)).rejects.toThrow('Sign in');
  });

  test('attachment text search sends the stored targets and returns only matching keys', async () => {
    callableResponse = { matchedKeys: ['lesson:l1:2'], skipped: 1 };
    const targets = [{ kind: 'lesson_attachment', lessonId: 'l1', index: 2 }, { kind: 'resource', resourceId: 'r1' }];
    const page = await courseMediaLinkService.searchAttachmentText({ courseId: 'c1', query: 'cafe', targets });
    expect(page).toEqual({ matchedKeys: ['lesson:l1:2'], skipped: 1 });
    expect(requests).toEqual([{ action: 'search_course_attachment_text', courseId: 'c1', query: 'cafe', targets }]);
  });

  test('attachment text search needs a signed-in account and drops a result after an account change', async () => {
    auth.currentUser = null;
    await expect(courseMediaLinkService.searchAttachmentText({ courseId: 'c1', query: 'cafe', targets: [] })).rejects.toThrow('Sign in');
    expect(requests.length).toBe(0);
    auth.currentUser = { uid: 'user-1' };
    sessionOwner = 'user-2';
    callableResponse = { matchedKeys: ['resource:r1'], skipped: 0 };
    await expect(courseMediaLinkService.searchAttachmentText({ courseId: 'c1', query: 'cafe', targets: [{ kind: 'resource', resourceId: 'r1' }] })).rejects.toThrow('account changed');
    sessionOwner = null;
    callableError = Object.assign(new Error('denied'), { code: 'functions/permission-denied' });
    await expect(courseMediaLinkService.searchAttachmentText({ courseId: 'c1', query: 'cafe', targets: [] })).rejects.toMatchObject({ code: 'functions/permission-denied' });
  });

  test('cached links are renewed a minute before they expire', () => {
    const now = Date.parse('2026-11-24T12:00:00Z');
    expect(isReusableLink('2026-11-24T12:15:00.000Z', now)).toBe(true);
    expect(isReusableLink(new Date(now + LINK_RENEW_MARGIN_MS).toISOString(), now)).toBe(false);
    expect(isReusableLink(null, now)).toBe(false);
  });
});
