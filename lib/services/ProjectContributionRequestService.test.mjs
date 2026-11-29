import { beforeEach, describe, expect, mock, test } from 'bun:test';

const callableCalls = [];
let callableResult = {};
let callableFailure = null;
let generatedIds = 0;
const guardedRoutes = [];

mock.module('@/lib/firebaseConfig', () => ({ auth: { currentUser: { uid: 'manager1' } }, db: {}, storage: {} }));
mock.module('./NativeSessionService', () => ({ nativeSessionService: { ensure: async () => undefined, assertOwner: () => undefined } }));
mock.module('./ContentDraftService', () => ({ contentDraftService: { newId: async () => `generated${++generatedIds}` } }));
mock.module('./PageAccessService', () => ({ pageAccessService: { assertMutation: (route) => { guardedRoutes.push(route); } } }));
mock.module('./ReliabilityDecoderService', () => ({ reliabilityDecoder: { object: (value) => (value && typeof value === 'object' ? value : {}) } }));
mock.module('./ProjectOperationsService', () => ({
  projectOperationsService: {
    isDefiniteRefusal: (error) => ['aborted', 'invalid-argument', 'failed-precondition', 'permission-denied', 'not-found'].includes(String(error?.code ?? '').replace(/^functions\//, '')),
  },
}));
mock.module('@react-native-firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: (_functions, name) => async (input) => {
    callableCalls.push({ name, input });
    if (callableFailure) { const failure = callableFailure; callableFailure = null; throw failure; }
    return { data: callableResult };
  },
}));

const { projectContributionRequestService: service } = await import('./ProjectContributionRequestService.ts');

const fields = { title: 'Flyer', description: '', skills: ['Design'], estimatedHours: null, closesOn: '2026-12-10', maxContributors: 2 };

beforeEach(() => {
  callableCalls.length = 0;
  guardedRoutes.length = 0;
  callableResult = {};
  callableFailure = null;
});

describe('ProjectContributionRequestService', () => {
  test('lists are reads (no operation ID, no mutation guard) and pass the cursor only when given', async () => {
    callableResult = { enabled: false };
    expect(await service.list('p1')).toEqual({ enabled: false });
    await service.listForCommunity('c1', 'next');
    await service.listOffers('p1', 'r1');
    expect(callableCalls.map((call) => call.input)).toEqual([
      { action: 'contribution_list', projectId: 'p1' },
      { action: 'contribution_community_list', communityId: 'c1', cursor: 'next' },
      { action: 'contribution_offers', projectId: 'p1', requestId: 'r1' },
    ]);
    expect(callableCalls.every((call) => call.name === 'mutateProjectMembership')).toBe(true);
    expect(guardedRoutes).toEqual([]);
  });

  test('create keeps the request ID and operation ID across a lost answer', async () => {
    callableFailure = Object.assign(new Error('unavailable'), { code: 'functions/unavailable' });
    await expect(service.create('p1', fields, 'req1')).rejects.toThrow('unavailable');
    callableResult = { requestId: 'req1', revision: 1 };
    expect(await service.create('p1', fields, 'req1')).toEqual({ requestId: 'req1', revision: 1 });
    expect(callableCalls[0].input.operationId).toBe(callableCalls[1].input.operationId);
    expect(callableCalls[1].input).toEqual({ action: 'contribution_create', projectId: 'p1', requestId: 'req1', fields, operationId: callableCalls[1].input.operationId });
    expect(guardedRoutes).toEqual(['/projectManagement', '/projectManagement']);
  });

  test('a definite refusal frees the operation ID; offers are guarded by the Projects page, as the server checks', async () => {
    callableFailure = Object.assign(new Error('off'), { code: 'functions/failed-precondition', details: { reason: 'feature-off', flag: 'EPROJECTS_CONTRIBUTION_REQUESTS' } });
    const refusal = await service.offer('p1', 'r1', '  I can help  ').catch((error) => error);
    expect(service.isFeatureOff(refusal)).toBe(true);
    expect(service.messageOf(refusal, 'x')).toBe('Contribution requests are switched off right now.');
    callableResult = { requestId: 'r1', status: 'pending' };
    expect(await service.offer('p1', 'r1', 'I can help')).toEqual({ requestId: 'r1', status: 'pending' });
    expect(callableCalls[0].input.operationId).not.toBe(callableCalls[1].input.operationId);
    expect(callableCalls[1].input).toEqual({ action: 'contribution_offer', projectId: 'p1', requestId: 'r1', message: 'I can help', operationId: callableCalls[1].input.operationId });
    expect(guardedRoutes).toEqual(['/projectManagement', '/projectManagement']);
  });

  test('update, close, decide and withdraw send the contract shapes', async () => {
    callableResult = { requestId: 'r1', revision: 4, status: 'accepted' };
    await service.update('p1', 'r1', 3, { maxContributors: 3 });
    await service.close('p1', 'r1');
    expect(await service.decide('p1', 'r1', 'u2', 'accept')).toEqual({ requestId: 'r1', status: 'accepted' });
    await service.withdraw('p1', 'r1');
    const shapes = callableCalls.map(({ input }) => { const { operationId, ...rest } = input; expect(typeof operationId).toBe('string'); return rest; });
    expect(shapes).toEqual([
      { action: 'contribution_update', projectId: 'p1', requestId: 'r1', expectedRevision: 3, fields: { maxContributors: 3 } },
      { action: 'contribution_close', projectId: 'p1', requestId: 'r1' },
      { action: 'contribution_decide', projectId: 'p1', requestId: 'r1', offerUid: 'u2', decision: 'accept' },
      { action: 'contribution_withdraw', projectId: 'p1', requestId: 'r1' },
    ]);
    expect(service.isConflict({ code: 'functions/aborted' })).toBe(true);
  });
});
