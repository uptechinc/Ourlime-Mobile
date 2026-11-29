import { beforeEach, describe, expect, mock, test } from 'bun:test';

const auth = { currentUser: { uid: 'user-1' } };
let callableResponse = {};
let callableError = null;
const requests = [];

// The same exports as the other service tests' mock, so the files can run together.
mock.module('@/lib/firebaseConfig', () => ({ app: { options: { storageBucket: 'demo.appspot.com' } }, auth, db: {}, storage: {} }));
mock.module('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: (_functions, name) => async (request) => {
    requests.push({ name, request });
    if (callableError) throw callableError;
    return { data: callableResponse };
  },
}));
let sessionOwner = null;
mock.module('./NativeSessionService', () => ({ nativeSessionService: {
  assertOwner: (userId) => { if (sessionOwner && sessionOwner !== userId) throw new Error('Your account changed.'); },
  ensure: async () => undefined,
} }));

const { courseStaffingService, readCourseReference, cleanUserName } = await import('./CourseStaffingService.ts');

beforeEach(() => {
  auth.currentUser = { uid: 'user-1' };
  callableResponse = {};
  callableError = null;
  requests.length = 0;
  sessionOwner = null;
});

describe('CourseStaffingService', () => {
  test('course references accept a pasted link or an id, and refuse anything else', () => {
    expect(readCourseReference('https://ourlime.com/eLearning/courses/abc_123?cohort=x')).toBe('abc_123');
    expect(readCourseReference('  abc-123 ')).toBe('abc-123');
    expect(readCourseReference('not an id')).toBe('');
    expect(readCourseReference('')).toBe('');
    expect(cleanUserName(' @@teacher ')).toBe('teacher');
  });

  test('invitations and hand-overs go through manageLearning with the server action names', async () => {
    callableResponse = { invitation: { id: 'c1_u2', status: 'pending' } };
    expect((await courseStaffingService.invite('c1', '@helper', ['k1'])).status).toBe('pending');
    callableResponse = { transfer: { courseId: 'c1', status: 'pending' } };
    await courseStaffingService.proposeTransfer('c1', 'other', true);
    await courseStaffingService.respondToTransfer('c1', false);
    callableResponse = { communityLinking: 'approval' };
    expect(await courseStaffingService.setCommunityLinking('c1', 'approval')).toBe('approval');
    expect(requests.map((entry) => [entry.name, entry.request.action])).toEqual([
      ['manageLearning', 'invite_course_staff'], ['manageLearning', 'propose_course_transfer'],
      ['manageLearning', 'respond_course_transfer'], ['manageLearning', 'set_community_linking'],
    ]);
    expect(requests[0].request).toEqual({ action: 'invite_course_staff', courseId: 'c1', userName: 'helper', cohortIds: ['k1'] });
    expect(requests[1].request.keepAsAssistant).toBe(true);
  });

  test('signed out, a failing server, or a changed account surface as errors', async () => {
    auth.currentUser = null;
    await expect(courseStaffingService.getMine()).rejects.toThrow('Sign in to continue.');
    auth.currentUser = { uid: 'user-1' };
    callableError = new Error('Only the course instructor can invite assistants.');
    await expect(courseStaffingService.invite('c1', 'x', ['k'])).rejects.toThrow('Only the course instructor');
    callableError = null;
    sessionOwner = 'someone-else';
    await expect(courseStaffingService.getOverview('c1')).rejects.toThrow('Your account changed.');
  });
});
