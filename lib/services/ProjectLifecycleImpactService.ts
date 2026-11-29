import { auth } from '@/lib/firebaseConfig';
import { contentDraftService } from './ContentDraftService';
import { nativeSessionService } from './NativeSessionService';
import { pageAccessService } from './PageAccessService';
import { reliabilityDecoder } from './ReliabilityDecoderService';
import {
  EMPTY_LIFECYCLE_IMPACT_STATE, decodeCommunityCancellations, decodeCommunityImpactCards, decodeLifecycleImpactState, decodePublicImpact,
} from './ProjectLifecycleImpactRules';
import type { CommunityCancellationCard, CommunityImpactCard, LifecycleImpactState, PublicImpactRecord } from '@/lib/types/projectLifecycleImpact';
import type { ProjectStatus } from '@/lib/types/project';

type Source = { [key: string]: unknown };
type Request = { action: string; [key: string]: unknown };
type Listener = (state: LifecycleImpactState) => void;
type Entry = { state: LifecycleImpactState | null; loading: Promise<LifecycleImpactState> | null; listeners: Set<Listener> };

const DEFINITE = ['aborted', 'invalid-argument', 'failed-precondition', 'permission-denied', 'not-found', 'unauthenticated', 'already-exists', 'resource-exhausted'];

/** The callable error code without the "functions/" prefix ('' when unknown). */
export function lifecycleImpactErrorCode(error: unknown): string {
  return error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code).replace(/^functions\//, '') : '';
}

/**
 * App client for the Round 3 lifecycle and impact features (flagged on the server; see the website's
 * functions/src/ProjectLifecycleImpactService.ts). Everything goes through the mutateProjectMembership callable. The
 * project screen reads lifecycle_impact_state once and shares it between the status sheet, banner, outcome card and
 * overview through a small per-project cache. A refused or unknown read (older server, flag off) means "all off".
 */
export class ProjectLifecycleImpactService {
  private static instance: ProjectLifecycleImpactService;
  private constructor() {}
  public static getInstance(): ProjectLifecycleImpactService { return this.instance ??= new ProjectLifecycleImpactService(); }
  private readonly entries = new Map<string, Entry>();
  private readonly operations = new Map<string, string>();

  private entry(projectId: string): Entry {
    let entry = this.entries.get(projectId);
    if (!entry) { entry = { state: null, loading: null, listeners: new Set() }; this.entries.set(projectId, entry); }
    return entry;
  }

  public cached(projectId: string): LifecycleImpactState | null { return this.entries.get(projectId)?.state ?? null; }

  public subscribe(projectId: string, listener: Listener): () => void {
    const entry = this.entry(projectId);
    entry.listeners.add(listener);
    return () => { entry.listeners.delete(listener); };
  }

  public async state(projectId: string, force = false): Promise<LifecycleImpactState> {
    const entry = this.entry(projectId);
    if (!force && entry.state) return entry.state;
    if (!force && entry.loading) return await entry.loading;
    const loading = this.call({ action: 'lifecycle_impact_state', projectId }, false)
      .then((result) => decodeLifecycleImpactState(result))
      .catch((error: unknown) => {
        if (!DEFINITE.includes(lifecycleImpactErrorCode(error))) console.error('[ProjectLifecycleImpactService.state] Error:', error);
        return EMPTY_LIFECYCLE_IMPACT_STATE;
      });
    entry.loading = loading;
    const state = await loading;
    if (entry.loading === loading) { entry.state = state; entry.loading = null; }
    entry.listeners.forEach((listener) => listener(state));
    return state;
  }

  public async refresh(projectId: string): Promise<void> { await this.state(projectId, true); }

  // ── Cancellation approval ──
  public async requestCancellation(projectId: string, expectedStatus: ProjectStatus, reason: string): Promise<void> {
    await this.send(['cancellation_request', projectId, expectedStatus, reason.trim()], { action: 'cancellation_request', projectId, expectedStatus, reason: reason.trim() });
    await this.refresh(projectId);
  }
  public async withdrawCancellation(projectId: string, requestId: string): Promise<void> {
    await this.send(['cancellation_withdraw', projectId, requestId], { action: 'cancellation_withdraw', projectId, requestId });
    await this.refresh(projectId);
  }
  public async decideCancellation(projectId: string, requestId: string, decision: 'approve' | 'decline', note: string): Promise<string> {
    const result = await this.send(['cancellation_decide', projectId, requestId, decision, note.trim()], { action: 'cancellation_decide', projectId, requestId, decision, note: note.trim() }, false);
    return typeof result.status === 'string' ? result.status : '';
  }
  public async communityCancellations(communityId: string): Promise<{ canDecide: boolean; requests: CommunityCancellationCard[] }> {
    return decodeCommunityCancellations(await this.call({ action: 'cancellation_community_list', communityId }, false));
  }

  // ── Impact publication and the Community card ──
  public async publishImpact(projectId: string, outcomeId: string, creditRevision: number): Promise<void> {
    await this.send(['impact_publish', projectId, outcomeId, creditRevision], { action: 'impact_publish', projectId, outcomeId, expectedCreditRevision: creditRevision });
    await this.refresh(projectId);
  }
  public async unpublishImpact(projectId: string): Promise<void> {
    await this.send(['impact_unpublish', projectId], { action: 'impact_unpublish', projectId });
    await this.refresh(projectId);
  }
  public async publicImpact(projectId: string): Promise<PublicImpactRecord | null> {
    return decodePublicImpact((await this.call({ action: 'impact_public_get', projectId }, false)).impact);
  }
  public async requestShare(projectId: string): Promise<void> {
    await this.send(['impact_share_request', projectId], { action: 'impact_share_request', projectId });
    await this.refresh(projectId);
  }
  public async removeShare(projectId: string): Promise<void> {
    await this.send(['impact_share_remove', projectId], { action: 'impact_share_remove', projectId }, false);
    if (this.entries.has(projectId)) await this.refresh(projectId);
  }
  public async decideShare(projectId: string, decision: 'approve' | 'decline'): Promise<void> {
    await this.send(['impact_share_decide', projectId, decision], { action: 'impact_share_decide', projectId, decision }, false);
  }
  public async communityImpactCards(communityId: string): Promise<{ canDecide: boolean; cards: CommunityImpactCard[] }> {
    return decodeCommunityImpactCards(await this.call({ action: 'impact_community_list', communityId }, false));
  }

  private async send(identityParts: unknown[], request: Request, projectMutation = true): Promise<Source> {
    const identity = JSON.stringify([this.requireUserId(), ...identityParts]);
    const operationId = this.operations.get(identity) ?? await contentDraftService.newId();
    this.operations.set(identity, operationId);
    try {
      const result = await this.call({ ...request, operationId }, projectMutation);
      this.operations.delete(identity);
      return result;
    } catch (error: unknown) {
      if (DEFINITE.includes(lifecycleImpactErrorCode(error))) this.operations.delete(identity);
      throw error;
    }
  }

  /** Community approvers act from the Community, so their answers skip the local Projects page gate (the server checks). */
  private async call(request: Request, projectMutation: boolean): Promise<Source> {
    const userId = this.requireUserId();
    if (projectMutation) pageAccessService.assertMutation('/projectManagement');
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

export const projectLifecycleImpactService = ProjectLifecycleImpactService.getInstance();
