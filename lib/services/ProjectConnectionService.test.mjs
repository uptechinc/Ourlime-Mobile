import { beforeEach, describe, expect, mock, test } from 'bun:test';

// bun shares module mocks across the test files of one run and fixes a mock's export names the first time it is
// registered, so each mock below exports the same names the other eProjects tests use for that module.
const callableCalls = [];
let callableResult = {};
let generatedIds = 0;
/** What the fake Firestore returns for the next getDocs call. */
let pageDocuments = [];

mock.module('@/lib/firebaseConfig', () => ({ auth: { currentUser: { uid: 'pm' } }, db: {}, storage: {} }));
mock.module('./NativeSessionService', () => ({ nativeSessionService: { ensure: async () => undefined, assertOwner: () => undefined } }));
mock.module('./ContentDraftService', () => ({ contentDraftService: { newId: async () => `generated${++generatedIds}` } }));
mock.module('./PageAccessService', () => ({ pageAccessService: { assertMutation: () => undefined } }));
mock.module('./ReliabilityDecoderService', () => ({ reliabilityDecoder: { object: (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) } }));
mock.module('./ProjectOperationsService', () => ({
  projectOperationsService: {
    isDefiniteRefusal: (error) => ['aborted', 'invalid-argument', 'failed-precondition', 'permission-denied', 'not-found'].includes(String(error?.code ?? '').replace(/^functions\//, '')),
  },
}));
mock.module('@react-native-firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: (_functions, name) => async (input) => {
    callableCalls.push({ name, input });
    return { data: callableResult };
  },
}));
const noop = () => ({});
mock.module('firebase/firestore', () => ({
  addDoc: noop, collection: (...path) => ({ path: path.slice(1).join('/') }), deleteDoc: noop, deleteField: noop, documentId: noop, doc: noop, endAt: noop,
  onSnapshotsInSync: noop, getDoc: noop, getDocs: async () => ({ docs: pageDocuments, size: pageDocuments.length }), getDocsFromServer: noop, limit: noop,
  onSnapshot: noop, orderBy: noop, query: (source) => source, serverTimestamp: noop, setDoc: noop, startAfter: noop, updateDoc: noop, where: noop,
}));

const { projectConnectionService } = await import('./ProjectConnectionService.ts');
const { projectTaskThreadService, TASK_THREAD_PAGE_SIZE } = await import('./ProjectTaskThreadService.ts');

const snapshot = (id, data) => ({ id, data: () => data });

beforeEach(() => {
  callableCalls.length = 0;
  callableResult = {};
  pageDocuments = [];
});

describe('Event and Job link parsing', () => {
  test('reads pasted website and app links, with or without a trailing path, query or fragment', () => {
    expect(projectConnectionService.parseTarget('https://ourlime.com/events/abc123', 'job')).toEqual({ kind: 'event', targetId: 'abc123' });
    expect(projectConnectionService.parseTarget('  https://www.ourlime.com/jobs/Job_9-x/  ', 'event')).toEqual({ kind: 'job', targetId: 'Job_9-x' });
    expect(projectConnectionService.parseTarget('/events/e1?ref=share#top', 'job')).toEqual({ kind: 'event', targetId: 'e1' });
    expect(projectConnectionService.parseTarget('ourlime://jobs/j7', 'event')).toEqual({ kind: 'job', targetId: 'j7' });
  });

  test('a bare ID takes the chosen kind', () => {
    expect(projectConnectionService.parseTarget('evt42', 'event')).toEqual({ kind: 'event', targetId: 'evt42' });
    expect(projectConnectionService.parseTarget('job-42', 'job')).toEqual({ kind: 'job', targetId: 'job-42' });
  });

  test('anything else is refused', () => {
    for (const input of ['', '   ', 'https://ourlime.com/market/x1', 'two words', 'bad/id', 'x'.repeat(151), '/events/', 'https://example.com/events/a b']) {
      expect(projectConnectionService.parseTarget(input, 'event')).toBeNull();
    }
  });

  test('listed links keep unavailable records without details, and the request is a read', async () => {
    callableResult = { links: [
      { id: 'event_e1_project', kind: 'event', targetId: 'e1', taskId: '', available: true, title: 'Launch party', date: '2026-12-20', createdBy: 'pm', createdAt: '2026-12-01T00:00:00.000Z' },
      { id: 'job_j1_t1', kind: 'job', targetId: 'j1', taskId: 't1', available: false, title: '', date: '', createdBy: 'pm', createdAt: '2026-12-02T00:00:00.000Z' },
    ] };
    const links = await projectConnectionService.listLinks('p1');
    expect(callableCalls).toEqual([{ name: 'mutateProjectMembership', input: { action: 'link_list', projectId: 'p1' } }]);
    expect(links.map((link) => [link.id, link.kind, link.available, link.title])).toEqual([['event_e1_project', 'event', true, 'Launch party'], ['job_j1_t1', 'job', false, '']]);
  });
});

describe('task comments: subcollection pages merged with the legacy array', () => {
  const legacy = [
    { id: 'c1', author: 'member', userId: 'member', authorName: 'Member', content: 'Old copy', timestamp: '2026-11-01T10:00:00.000Z', mentions: [] },
    { id: 'c0', author: 'member', userId: 'member', authorName: 'Member', content: 'Oldest', timestamp: '2026-10-01T10:00:00.000Z', mentions: [] },
  ];

  test('an entry in both places counts once and the subcollection copy wins; newest first', async () => {
    pageDocuments = [
      snapshot('c2', { userId: 'pm', authorName: 'PM', content: 'New', timestamp: '2026-12-02T10:00:00.000Z', mentions: ['member'] }),
      snapshot('c1', { userId: 'member', authorName: 'Member', content: 'Migrated copy', timestamp: '2026-11-01T10:00:00.000Z', editedAt: '2026-11-02T00:00:00.000Z' }),
    ];
    const page = await projectTaskThreadService.commentPage('p1', 't1', null);
    expect(page.hasMore).toBe(false);
    const merged = projectTaskThreadService.merge(page.entries, legacy, page.hasMore);
    expect(merged.map((comment) => [comment.id, comment.content])).toEqual([['c2', 'New'], ['c1', 'Migrated copy'], ['c0', 'Oldest']]);
    expect(merged[1].editedAt).toBe('2026-11-02T00:00:00.000Z');
    expect(merged[0].mentions).toEqual(['member']);
  });

  test('while older pages remain, legacy entries older than the loaded page wait, so paging stays in order', () => {
    const loaded = [{ id: 'c9', timestamp: '2026-11-15T00:00:00.000Z' }];
    expect(projectTaskThreadService.merge(loaded, legacy, true).map((entry) => entry.id)).toEqual(['c9']);
    expect(projectTaskThreadService.merge(loaded, legacy, false).map((entry) => entry.id)).toEqual(['c9', 'c1', 'c0']);
  });

  test('a task never migrated shows its legacy comments alone; empty comments are skipped', async () => {
    pageDocuments = [snapshot('blank', { userId: 'pm', content: '', timestamp: '2026-12-01T00:00:00.000Z' })];
    const page = await projectTaskThreadService.commentPage('p1', 't1', null);
    expect(page.entries).toEqual([]);
    expect(projectTaskThreadService.merge(page.entries, legacy, page.hasMore).map((entry) => entry.id)).toEqual(['c1', 'c0']);
  });

  test('a full page plus one more means there are older entries to load', async () => {
    pageDocuments = Array.from({ length: TASK_THREAD_PAGE_SIZE + 1 }, (_, index) => snapshot(`c${100 - index}`, { userId: 'pm', content: `Note ${index}`, timestamp: `2026-12-01T00:${String(59 - index).padStart(2, '0')}:00.000Z` }));
    const page = await projectTaskThreadService.commentPage('p1', 't1', null);
    expect(page.entries).toHaveLength(TASK_THREAD_PAGE_SIZE);
    expect(page.hasMore).toBe(true);
    expect(page.cursor?.id).toBe(`c${100 - (TASK_THREAD_PAGE_SIZE - 1)}`);
  });
});
