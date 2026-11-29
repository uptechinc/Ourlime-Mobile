import type {
  CancellationRequestStatus, CancellationRequestView, CommunityCancellationCard, CommunityImpactCard, ImpactBlocker, ImpactPublicationState,
  ImpactShareStatus, LifecycleImpactState, PublicImpactRecord,
} from '@/lib/types/projectLifecycleImpact';

/**
 * Pure decoders and copy for the Round 3 lifecycle and impact features (mirror of the website lib/projects/ProjectLifecycleImpactRules.ts; mirrored in Ourlime-Mobile
 * lib/services/ProjectLifecycleImpactRules.ts). Tolerant: an older server that does not know these actions, or any
 * malformed answer, reads as "every feature off", so the clients show exactly what they showed before.
 */
type Source = { [key: string]: unknown };

const object = (value: unknown): Source => (value && typeof value === 'object' && !Array.isArray(value) ? value as Source : {});
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : 0);
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []);

const REQUEST_STATUSES: readonly CancellationRequestStatus[] = ['pending', 'approved', 'declined', 'withdrawn', 'expired'];
const BLOCKERS: readonly ImpactBlocker[] = ['not-completed', 'no-outcome', 'no-summary', 'contributors-waiting', 'learning-project'];
const SHARE_STATUSES: readonly ImpactShareStatus[] = ['pending', 'active', 'declined', 'ended'];

export const CANCELLATION_EXPIRY_DAYS = 14;
export const CANCELLATION_NOTE_LIMIT = 500;

export const EMPTY_LIFECYCLE_IMPACT_STATE: LifecycleImpactState = {
  features: { cancellationApprovals: false, learningContext: false, impactPublication: false, knowledgeReuse: false },
  cancellation: null, learningContext: null, publication: null,
};

function request(value: unknown): CancellationRequestView | null {
  const item = object(value);
  const status = REQUEST_STATUSES.find((entry) => entry === item.status);
  if (!status || !text(item.requestId)) return null;
  return {
    requestId: text(item.requestId), status, reason: text(item.reason), fromStatus: text(item.fromStatus), requestedAt: text(item.requestedAt), expiresAt: text(item.expiresAt),
    communityId: text(item.communityId), communityName: text(item.communityName), decidedAt: text(item.decidedAt), decisionNote: text(item.decisionNote),
    closedReason: text(item.closedReason), requestedByYou: item.requestedByYou === true,
  };
}

export function decodePublicImpact(value: unknown): PublicImpactRecord | null {
  const item = object(value);
  if (!text(item.projectId)) return null;
  return {
    projectId: text(item.projectId), title: text(item.title) || 'Untitled project', summary: text(item.summary), results: text(item.results),
    contributorNames: strings(item.contributorNames).slice(0, 30), acceptedDeliverableCount: count(item.acceptedDeliverableCount), completedAt: text(item.completedAt), publishedAt: text(item.publishedAt),
  };
}

function publication(value: unknown): ImpactPublicationState | null {
  const item = object(value);
  if (!('published' in item)) return null;
  const preview = decodePublicImpact({ ...object(item.preview), publishedAt: '' });
  const share = object(item.share);
  const shareStatus = SHARE_STATUSES.find((entry) => entry === share.status);
  return {
    published: item.published === true, publishedAt: text(item.publishedAt),
    blockers: strings(item.blockers).filter((entry): entry is ImpactBlocker => (BLOCKERS as readonly string[]).includes(entry)),
    outcomeId: text(item.outcomeId), creditRevision: count(item.creditRevision),
    preview: item.preview ? preview && { projectId: preview.projectId, title: preview.title, summary: preview.summary, results: preview.results, contributorNames: preview.contributorNames, acceptedDeliverableCount: preview.acceptedDeliverableCount, completedAt: preview.completedAt } : null,
    share: shareStatus ? { status: shareStatus, communityName: text(share.communityName) || 'the Community', canRequest: share.canRequest === true } : null,
  };
}

/** The lifecycle_impact_state answer ({ state }). */
export function decodeLifecycleImpactState(value: unknown): LifecycleImpactState {
  const state = object(object(value).state);
  const features = object(state.features);
  const on = (key: string) => features[key] === true;
  const cancellation = object(state.cancellation);
  const learning = object(state.learningContext);
  return {
    features: { cancellationApprovals: on('cancellationApprovals'), learningContext: on('learningContext'), impactPublication: on('impactPublication'), knowledgeReuse: on('knowledgeReuse') },
    cancellation: on('cancellationApprovals') && state.cancellation ? { required: cancellation.required === true, communityName: text(cancellation.communityName), request: request(cancellation.request) } : null,
    learningContext: on('learningContext') && text(learning.courseTitle) ? { courseId: text(learning.courseId), courseTitle: text(learning.courseTitle), assignmentTitle: text(learning.assignmentTitle) } : null,
    publication: on('impactPublication') ? publication(state.publication) : null,
  };
}

export function decodeCommunityCancellations(value: unknown): { canDecide: boolean; requests: CommunityCancellationCard[] } {
  const item = object(value);
  const requests = (Array.isArray(item.requests) ? item.requests : []).flatMap((raw): CommunityCancellationCard[] => {
    const entry = object(raw);
    if (!text(entry.projectId) || !text(entry.requestId)) return [];
    return [{ projectId: text(entry.projectId), projectName: text(entry.projectName) || 'Untitled project', requestId: text(entry.requestId), reason: text(entry.reason), requestedAt: text(entry.requestedAt), expiresAt: text(entry.expiresAt), requesterName: text(entry.requesterName) || 'A project manager' }];
  });
  return { canDecide: item.canDecide === true, requests };
}

export function decodeCommunityImpactCards(value: unknown): { canDecide: boolean; cards: CommunityImpactCard[] } {
  const item = object(value);
  const cards = (Array.isArray(item.cards) ? item.cards : []).flatMap((raw): CommunityImpactCard[] => {
    const record = decodePublicImpact(raw);
    const status = SHARE_STATUSES.find((entry) => entry === object(raw).status);
    return record && (status === 'active' || status === 'pending') ? [{ ...record, status }] : [];
  });
  return { canDecide: item.canDecide === true, cards };
}

/** Why publishing is not possible yet, in the team's words. */
export function impactBlockerCopy(blocker: ImpactBlocker): string {
  switch (blocker) {
    case 'not-completed': return 'The project must be completed.';
    case 'no-outcome': return 'Complete the project with an outcome report first.';
    case 'no-summary': return 'The outcome needs a summary of what the project achieved.';
    case 'contributors-waiting': return 'Every named contributor must agree to be named (and still be on the team).';
    case 'learning-project': return 'Course assignment plans cannot be published: instructor approval is not available yet.';
  }
}

/** Why a cancellation request ended without a decision. */
export function cancellationClosedCopy(reason: string): string {
  if (reason === 'project_changed') return 'The project changed before the Community answered, so the request lapsed.';
  if (reason === 'link_ended') return 'The Community link ended, so the request lapsed.';
  if (reason === 'requester_unavailable') return 'The person who asked is no longer an owner or admin, so the request lapsed.';
  return `Nobody answered within ${CANCELLATION_EXPIRY_DAYS} days, so the request expired.`;
}

/** Whole days left before an ISO time (0 once it has passed). */
export function daysLeft(expiresAt: string, now: number = Date.now()): number {
  const end = Date.parse(expiresAt);
  return Number.isFinite(end) ? Math.max(0, Math.ceil((end - now) / 86_400_000)) : 0;
}
