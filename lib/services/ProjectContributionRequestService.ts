import { auth } from '@/lib/firebaseConfig';
import { contentDraftService } from './ContentDraftService';
import { nativeSessionService } from './NativeSessionService';
import { pageAccessService } from './PageAccessService';
import { projectOperationsService } from './ProjectOperationsService';
import { reliabilityDecoder } from './ReliabilityDecoderService';
import {
  decodeProjectContributionCommunityList, decodeProjectContributionList, decodeProjectContributionOfferList,
  type ProjectContributionCommunityListResult, type ProjectContributionFieldsInput, type ProjectContributionListResult,
  type ProjectContributionMutationResult, type ProjectContributionOfferListResult, type ProjectContributionOfferResult,
  type ProjectContributionOfferStatus,
} from '@/lib/types/projectContributionRequests';

type Source = { [key: string]: unknown };
type ContributionRequest = { action: string; [key: string]: unknown };
/** The page whose access rules govern a change: project managers act from the project, members offer from the Community. */
// The server checks /projectManagement page access for every change, offers and withdrawals included.
type ChangeRoute = '/projectManagement';

const OFFER_STATUSES: readonly ProjectContributionOfferStatus[] = ['pending', 'accepted', 'declined', 'withdrawn', 'closed'];

/**
 * Contribution requests for the app, through the mutateProjectMembership callable (website: POST /api/projects/operations,
 * the same server code in functions/src/ProjectContributionRequestService.ts). Lists answer { enabled: false } while the
 * server flag EPROJECTS_CONTRIBUTION_REQUESTS is off, and the screens then show nothing. Each intended change keeps one
 * operation ID until the server answers definitely, so a retry after a lost response is applied once.
 */
export class ProjectContributionRequestService {
  private static instance: ProjectContributionRequestService;
  private readonly operations = new Map<string, string>();
  private constructor() {}
  public static getInstance(): ProjectContributionRequestService { return this.instance ??= new ProjectContributionRequestService(); }

  // ── Project side (accepted project members read; owner/admin manage) ──

  public async list(projectId: string, cursor: string | null = null): Promise<ProjectContributionListResult> {
    return decodeProjectContributionList(await this.call({ action: 'contribution_list', projectId, ...(cursor ? { cursor } : {}) }, 'read'));
  }

  public async create(projectId: string, fields: Required<ProjectContributionFieldsInput>, requestId?: string): Promise<ProjectContributionMutationResult> {
    const id = requestId ?? await contentDraftService.newId();
    const result = await this.send(['contribution_create', projectId, id], { action: 'contribution_create', projectId, requestId: id, fields }, '/projectManagement');
    return this.mutation(result, id);
  }

  public async update(projectId: string, requestId: string, expectedRevision: number, fields: ProjectContributionFieldsInput): Promise<ProjectContributionMutationResult> {
    const result = await this.send(['contribution_update', projectId, requestId, expectedRevision, fields], { action: 'contribution_update', projectId, requestId, expectedRevision, fields }, '/projectManagement');
    return this.mutation(result, requestId);
  }

  public async close(projectId: string, requestId: string): Promise<ProjectContributionMutationResult> {
    const result = await this.send(['contribution_close', projectId, requestId], { action: 'contribution_close', projectId, requestId }, '/projectManagement');
    return this.mutation(result, requestId);
  }

  public async listOffers(projectId: string, requestId: string, cursor: string | null = null): Promise<ProjectContributionOfferListResult> {
    return decodeProjectContributionOfferList(await this.call({ action: 'contribution_offers', projectId, requestId, ...(cursor ? { cursor } : {}) }, 'read'));
  }

  public async decide(projectId: string, requestId: string, offerUid: string, decision: 'accept' | 'decline'): Promise<ProjectContributionOfferResult> {
    const result = await this.send(['contribution_decide', projectId, requestId, offerUid, decision], { action: 'contribution_decide', projectId, requestId, offerUid, decision }, '/projectManagement');
    return this.offerResult(result, requestId);
  }

  // ── Community side (Community members) ──

  public async listForCommunity(communityId: string, cursor: string | null = null): Promise<ProjectContributionCommunityListResult> {
    return decodeProjectContributionCommunityList(await this.call({ action: 'contribution_community_list', communityId, ...(cursor ? { cursor } : {}) }, 'read'));
  }

  public async offer(projectId: string, requestId: string, message: string): Promise<ProjectContributionOfferResult> {
    const text = message.trim();
    const result = await this.send(['contribution_offer', projectId, requestId, text], { action: 'contribution_offer', projectId, requestId, message: text }, '/projectManagement');
    return this.offerResult(result, requestId);
  }

  public async withdraw(projectId: string, requestId: string): Promise<ProjectContributionOfferResult> {
    const result = await this.send(['contribution_withdraw', projectId, requestId], { action: 'contribution_withdraw', projectId, requestId }, '/projectManagement');
    return this.offerResult(result, requestId);
  }

  // ── Error reading ──

  private codeOf(error: unknown): string {
    return error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code).replace(/^functions\//, '') : '';
  }

  /** Someone else changed the request first (the server checks the revision). */
  public isConflict(error: unknown): boolean { return this.codeOf(error) === 'aborted'; }

  /** The server has contribution requests switched off (refused with details { reason: 'feature-off' }). */
  public isFeatureOff(error: unknown): boolean {
    if (this.codeOf(error) !== 'failed-precondition' || !error || typeof error !== 'object' || !('details' in error)) return false;
    const details = (error as { details?: unknown }).details;
    return Boolean(details && typeof details === 'object' && (details as { reason?: unknown }).reason === 'feature-off');
  }

  /** The caller may not see this (not a member, or the Community or project is gone). */
  public isNoAccess(error: unknown): boolean { return ['permission-denied', 'not-found'].includes(this.codeOf(error)); }

  /** A short message for a refused or failed change. */
  public messageOf(error: unknown, fallback: string): string {
    if (this.isFeatureOff(error)) return 'Contribution requests are switched off right now.';
    if (this.isConflict(error)) return 'Someone else changed this meanwhile. Check the latest version and try again.';
    return error instanceof Error && error.message ? error.message : fallback;
  }

  // ── Transport ──

  private mutation(result: Source, requestId: string): ProjectContributionMutationResult {
    return { requestId: typeof result.requestId === 'string' && result.requestId ? result.requestId : requestId, revision: typeof result.revision === 'number' ? result.revision : 0 };
  }

  private offerResult(result: Source, requestId: string): ProjectContributionOfferResult {
    const status = OFFER_STATUSES.includes(result.status as ProjectContributionOfferStatus) ? result.status as ProjectContributionOfferStatus : 'pending';
    return { requestId: typeof result.requestId === 'string' && result.requestId ? result.requestId : requestId, status };
  }

  private async send(identityParts: unknown[], request: ContributionRequest, route: ChangeRoute): Promise<Source> {
    const identity = JSON.stringify([this.requireUserId(), ...identityParts]);
    const operationId = this.operations.get(identity) ?? await contentDraftService.newId();
    this.operations.set(identity, operationId);
    try {
      const result = await this.call({ ...request, operationId }, 'change', route);
      this.operations.delete(identity);
      return result;
    } catch (error: unknown) {
      if (projectOperationsService.isDefiniteRefusal(error)) this.operations.delete(identity);
      throw error;
    }
  }

  private async call(request: ContributionRequest, kind: 'read' | 'change', route: ChangeRoute = '/projectManagement'): Promise<Source> {
    const userId = this.requireUserId();
    if (kind === 'change') pageAccessService.assertMutation(route);
    await nativeSessionService.ensure(userId);
    const { getFunctions, httpsCallable } = await import('@react-native-firebase/functions');
    const result = await httpsCallable(getFunctions(), 'mutateProjectMembership')(request);
    nativeSessionService.assertOwner(userId);
    return reliabilityDecoder.object(result.data) as Source;
  }

  private requireUserId(): string {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('You must be signed in to use projects.');
    return userId;
  }
}

export const projectContributionRequestService = ProjectContributionRequestService.getInstance();
