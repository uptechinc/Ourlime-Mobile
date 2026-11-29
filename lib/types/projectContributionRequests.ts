/**
 * eProjects contribution requests (functions/src/ProjectContributionRequestService.ts). A manager of a project linked to
 * a Community asks that Community's members for help; a member offers, withdraws, and a manager accepts (which sends a
 * normal project invitation with the member role) or declines. Mirrored unchanged in
 * shared/types/projectContributionRequests.ts and Ourlime-Mobile/lib/types/projectContributionRequests.ts.
 * Behind the server flag EPROJECTS_CONTRIBUTION_REQUESTS (off unless it is exactly "enabled").
 */
export const PROJECT_CONTRIBUTION_LIMITS = {
  title: 120,
  description: 2000,
  skills: 10,
  skillLength: 40,
  maxHours: 1000,
  maxContributors: 20,
  /** A request can stay open for at most this many days from today. */
  maxOpenDays: 180,
  message: 500,
  openRequestsPerProject: 10,
  offersPerRequest: 100,
  pageSize: 20,
} as const;

export type ProjectContributionRequestStatus = 'open' | 'closed';
/** What a request means right now: open, full (accepted reached the cap), past its close date, or closed by a manager. */
export type ProjectContributionRequestState = 'open' | 'full' | 'expired' | 'closed';
export type ProjectContributionOfferStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'closed';

/** A request as project members see it. */
export type ProjectContributionRequest = {
  id: string;
  title: string;
  description: string;
  skills: string[];
  /** null when the manager gave no estimate. */
  estimatedHours: number | null;
  /** Last day offers are taken, YYYY-MM-DD. */
  closesOn: string;
  maxContributors: number;
  acceptedCount: number;
  pendingCount: number;
  status: ProjectContributionRequestStatus;
  state: ProjectContributionRequestState;
  revision: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

/** The caller's own offer on a request (Community view). */
export type ProjectContributionMyOffer = { status: ProjectContributionOfferStatus; message: string; updatedAt: string };

/** A request as Community members see it on the Community page. */
export type ProjectContributionCommunityRequest = {
  id: string;
  projectId: string;
  projectName: string;
  title: string;
  description: string;
  skills: string[];
  estimatedHours: number | null;
  closesOn: string;
  maxContributors: number;
  acceptedCount: number;
  state: ProjectContributionRequestState;
  myOffer: ProjectContributionMyOffer | null;
  /** The caller may offer now (open, not on the project, no live offer). */
  canOffer: boolean;
  /** The caller is already on the project (accepted or invited). */
  onProject: boolean;
};

/** An offer as project managers see it. */
export type ProjectContributionOffer = {
  uid: string;
  displayName: string;
  message: string;
  status: ProjectContributionOfferStatus;
  createdAt: string;
  updatedAt: string;
};

export type ProjectContributionFieldsInput = {
  title?: string;
  description?: string;
  skills?: string[];
  estimatedHours?: number | null;
  closesOn?: string;
  maxContributors?: number;
};

export type ProjectContributionListResult =
  | { enabled: false }
  | { enabled: true; linked: boolean; communityId: string; communityName: string; requests: ProjectContributionRequest[]; cursor: string | null; canManage: boolean };
export type ProjectContributionCommunityListResult =
  | { enabled: false }
  | { enabled: true; requests: ProjectContributionCommunityRequest[]; cursor: string | null };
export type ProjectContributionOfferListResult =
  | { enabled: false }
  | { enabled: true; offers: ProjectContributionOffer[]; cursor: string | null };
export type ProjectContributionMutationResult = { requestId: string; revision: number };
export type ProjectContributionOfferResult = { requestId: string; status: ProjectContributionOfferStatus };

const readText = (value: unknown): string => (typeof value === 'string' ? value : '');
const readTexts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : []);
const readCount = (value: unknown): number => (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0);
const readHours = (value: unknown): number | null => (typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null);
const readRecord = (value: unknown): { [key: string]: unknown } | null => (value && typeof value === 'object' && !Array.isArray(value) ? value as { [key: string]: unknown } : null);
const STATES: readonly ProjectContributionRequestState[] = ['open', 'full', 'expired', 'closed'];
const OFFER_STATUSES: readonly ProjectContributionOfferStatus[] = ['pending', 'accepted', 'declined', 'withdrawn', 'closed'];
const readState = (value: unknown): ProjectContributionRequestState => (STATES.includes(value as ProjectContributionRequestState) ? value as ProjectContributionRequestState : 'closed');
const readOfferStatus = (value: unknown): ProjectContributionOfferStatus => (OFFER_STATUSES.includes(value as ProjectContributionOfferStatus) ? value as ProjectContributionOfferStatus : 'closed');

/** Pure. Today's date (UTC) as YYYY-MM-DD; requests close at the end of their close day in UTC. */
export function contributionToday(nowMs: number = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

/** Pure. A request's state from its stored status, close day and counts. */
export function contributionRequestState(status: ProjectContributionRequestStatus, closesOn: string, acceptedCount: number, maxContributors: number, today: string): ProjectContributionRequestState {
  if (status === 'closed') return 'closed';
  if (closesOn && closesOn < today) return 'expired';
  if (acceptedCount >= maxContributors) return 'full';
  return 'open';
}

/** Pure. One request from a server response. */
export function decodeProjectContributionRequest(value: unknown): ProjectContributionRequest | null {
  const record = readRecord(value);
  const id = readText(record?.id);
  if (!record || !id) return null;
  return {
    id, title: readText(record.title) || 'Untitled request', description: readText(record.description), skills: readTexts(record.skills),
    estimatedHours: readHours(record.estimatedHours), closesOn: readText(record.closesOn), maxContributors: Math.max(1, readCount(record.maxContributors)),
    acceptedCount: readCount(record.acceptedCount), pendingCount: readCount(record.pendingCount), status: record.status === 'open' ? 'open' : 'closed',
    state: readState(record.state), revision: readCount(record.revision), createdBy: readText(record.createdBy), createdAt: readText(record.createdAt), updatedAt: readText(record.updatedAt),
  };
}

/** Pure. One Community-side request from a server response. */
export function decodeProjectContributionCommunityRequest(value: unknown): ProjectContributionCommunityRequest | null {
  const record = readRecord(value);
  const id = readText(record?.id); const projectId = readText(record?.projectId);
  if (!record || !id || !projectId) return null;
  const offer = readRecord(record.myOffer);
  return {
    id, projectId, projectName: readText(record.projectName) || 'Project', title: readText(record.title) || 'Untitled request', description: readText(record.description),
    skills: readTexts(record.skills), estimatedHours: readHours(record.estimatedHours), closesOn: readText(record.closesOn),
    maxContributors: Math.max(1, readCount(record.maxContributors)), acceptedCount: readCount(record.acceptedCount), state: readState(record.state),
    myOffer: offer ? { status: readOfferStatus(offer.status), message: readText(offer.message), updatedAt: readText(offer.updatedAt) } : null,
    canOffer: record.canOffer === true, onProject: record.onProject === true,
  };
}

/** Pure. One offer from a server response. */
export function decodeProjectContributionOffer(value: unknown): ProjectContributionOffer | null {
  const record = readRecord(value);
  const uid = readText(record?.uid);
  if (!record || !uid) return null;
  return { uid, displayName: readText(record.displayName) || 'Community member', message: readText(record.message), status: readOfferStatus(record.status), createdAt: readText(record.createdAt), updatedAt: readText(record.updatedAt) };
}

/** Pure. The contribution_list response; anything that is not an enabled list reads as switched off. */
export function decodeProjectContributionList(value: unknown): ProjectContributionListResult {
  const record = readRecord(value);
  if (!record || record.enabled !== true) return { enabled: false };
  const requests = Array.isArray(record.requests) ? record.requests.flatMap((entry) => { const decoded = decodeProjectContributionRequest(entry); return decoded ? [decoded] : []; }) : [];
  return { enabled: true, linked: record.linked === true, communityId: readText(record.communityId), communityName: readText(record.communityName), requests, cursor: readText(record.cursor) || null, canManage: record.canManage === true };
}

/** Pure. The contribution_community_list response. */
export function decodeProjectContributionCommunityList(value: unknown): ProjectContributionCommunityListResult {
  const record = readRecord(value);
  if (!record || record.enabled !== true) return { enabled: false };
  const requests = Array.isArray(record.requests) ? record.requests.flatMap((entry) => { const decoded = decodeProjectContributionCommunityRequest(entry); return decoded ? [decoded] : []; }) : [];
  return { enabled: true, requests, cursor: readText(record.cursor) || null };
}

/** Pure. The contribution_offers response. */
export function decodeProjectContributionOfferList(value: unknown): ProjectContributionOfferListResult {
  const record = readRecord(value);
  if (!record || record.enabled !== true) return { enabled: false };
  const offers = Array.isArray(record.offers) ? record.offers.flatMap((entry) => { const decoded = decodeProjectContributionOffer(entry); return decoded ? [decoded] : []; }) : [];
  return { enabled: true, offers, cursor: readText(record.cursor) || null };
}
