import { useCallback, useEffect, useRef, useState } from 'react';
import { projectContributionRequestService as contributionClientService } from '@/lib/services/ProjectContributionRequestService';
import type {
  ProjectContributionCommunityRequest, ProjectContributionFieldsInput, ProjectContributionOffer, ProjectContributionRequest,
} from '@/lib/types/projectContributionRequests';

export type ProjectContributionRequestsState = {
  /** null until the first answer; false while the server flag is off (the panel then shows nothing). */
  enabled: boolean | null;
  /** False when the project has no active Community link. */
  linked: boolean;
  communityId: string;
  communityName: string;
  requests: ProjectContributionRequest[];
  canManage: boolean;
  loading: boolean;
  loadingMore: boolean;
  error: string;
  hasMore: boolean;
};

const EMPTY_PROJECT: ProjectContributionRequestsState = { enabled: null, linked: false, communityId: '', communityName: '', requests: [], canManage: false, loading: true, loadingMore: false, error: '', hasMore: false };

const mergeById = <T extends { id: string }>(previous: T[], next: T[]): T[] => [...previous, ...next.filter((entry) => !previous.some((existing) => existing.id === entry.id))];

/**
 * Contribution requests for one project (app; website lib/hooks/useProjectContributionRequests.ts). One bounded page at a
 * time from the server (contribution_list). Changes reload the first page so revisions and counts are current.
 */
export function useProjectContributionRequests(projectId: string) {
  const [state, setState] = useState<ProjectContributionRequestsState>(EMPTY_PROJECT);
  const cursor = useRef<string | null>(null);
  const generation = useRef(0);

  const reload = useCallback(async (): Promise<void> => {
    const request = ++generation.current;
    setState((previous) => ({ ...previous, loading: true, error: '' }));
    try {
      const result = await contributionClientService.list(projectId);
      if (generation.current !== request) return;
      if (!result.enabled) {
        cursor.current = null;
        setState({ ...EMPTY_PROJECT, enabled: false, loading: false });
        return;
      }
      cursor.current = result.cursor;
      setState({ enabled: true, linked: result.linked, communityId: result.communityId, communityName: result.communityName, requests: result.requests, canManage: result.canManage, loading: false, loadingMore: false, error: '', hasMore: result.cursor !== null });
    } catch (failure: unknown) {
      console.error('[useProjectContributionRequests.reload] Error:', failure);
      if (generation.current !== request) return;
      setState((previous) => ({ ...previous, loading: false, error: 'Contribution requests could not be loaded. Try again.' }));
    }
  }, [projectId]);

  useEffect(() => { void reload(); }, [reload]);

  const loadMore = useCallback(async (): Promise<void> => {
    const from = cursor.current;
    if (!from) return;
    const request = generation.current;
    setState((previous) => ({ ...previous, loadingMore: true, error: '' }));
    try {
      const result = await contributionClientService.list(projectId, from);
      if (generation.current !== request || !result.enabled) return;
      cursor.current = result.cursor;
      setState((previous) => ({ ...previous, loadingMore: false, hasMore: result.cursor !== null, requests: mergeById(previous.requests, result.requests) }));
    } catch (failure: unknown) {
      console.error('[useProjectContributionRequests.loadMore] Error:', failure);
      if (generation.current === request) setState((previous) => ({ ...previous, loadingMore: false, error: 'More requests could not be loaded.' }));
    }
  }, [projectId]);

  /** requestId stays the same across retries of one intended request, so a lost answer never posts it twice. */
  const create = useCallback(async (requestId: string, fields: Required<ProjectContributionFieldsInput>): Promise<void> => {
    await contributionClientService.create(projectId, fields, requestId);
    await reload();
  }, [projectId, reload]);

  const update = useCallback(async (target: ProjectContributionRequest, fields: ProjectContributionFieldsInput): Promise<void> => {
    await contributionClientService.update(projectId, target.id, target.revision, fields);
    await reload();
  }, [projectId, reload]);

  const close = useCallback(async (target: ProjectContributionRequest): Promise<void> => {
    await contributionClientService.close(projectId, target.id);
    await reload();
  }, [projectId, reload]);

  return { ...state, reload, loadMore, create, update, close };
}

export type ProjectContributionOffersState = {
  enabled: boolean | null;
  offers: ProjectContributionOffer[];
  loading: boolean;
  loadingMore: boolean;
  error: string;
  hasMore: boolean;
};

const EMPTY_OFFERS: ProjectContributionOffersState = { enabled: null, offers: [], loading: true, loadingMore: false, error: '', hasMore: false };

/** Offers on one request, for its managers (contribution_offers). Loads only while `active` (the request is expanded). */
export function useProjectContributionOffers(projectId: string, requestId: string, active: boolean) {
  const [state, setState] = useState<ProjectContributionOffersState>(EMPTY_OFFERS);
  const cursor = useRef<string | null>(null);
  const generation = useRef(0);

  const reload = useCallback(async (): Promise<void> => {
    const request = ++generation.current;
    setState((previous) => ({ ...previous, loading: true, error: '' }));
    try {
      const result = await contributionClientService.listOffers(projectId, requestId);
      if (generation.current !== request) return;
      if (!result.enabled) { cursor.current = null; setState({ ...EMPTY_OFFERS, enabled: false, loading: false }); return; }
      cursor.current = result.cursor;
      setState({ enabled: true, offers: result.offers, loading: false, loadingMore: false, error: '', hasMore: result.cursor !== null });
    } catch (failure: unknown) {
      console.error('[useProjectContributionOffers.reload] Error:', failure);
      if (generation.current === request) setState((previous) => ({ ...previous, loading: false, error: 'Offers could not be loaded. Try again.' }));
    }
  }, [projectId, requestId]);

  useEffect(() => { if (active) void reload(); }, [active, reload]);

  const loadMore = useCallback(async (): Promise<void> => {
    const from = cursor.current;
    if (!from) return;
    const request = generation.current;
    setState((previous) => ({ ...previous, loadingMore: true, error: '' }));
    try {
      const result = await contributionClientService.listOffers(projectId, requestId, from);
      if (generation.current !== request || !result.enabled) return;
      cursor.current = result.cursor;
      setState((previous) => ({ ...previous, loadingMore: false, hasMore: result.cursor !== null, offers: [...previous.offers, ...result.offers.filter((offer) => !previous.offers.some((existing) => existing.uid === offer.uid))] }));
    } catch (failure: unknown) {
      console.error('[useProjectContributionOffers.loadMore] Error:', failure);
      if (generation.current === request) setState((previous) => ({ ...previous, loadingMore: false, error: 'More offers could not be loaded.' }));
    }
  }, [projectId, requestId]);

  const decide = useCallback(async (offer: ProjectContributionOffer, decision: 'accept' | 'decline'): Promise<void> => {
    await contributionClientService.decide(projectId, requestId, offer.uid, decision);
    await reload();
  }, [projectId, requestId, reload]);

  return { ...state, reload, loadMore, decide };
}

export type CommunityContributionRequestsState = {
  /** null until the first answer; false while the flag is off or the caller cannot see the Community's requests. */
  enabled: boolean | null;
  requests: ProjectContributionCommunityRequest[];
  loading: boolean;
  loadingMore: boolean;
  error: string;
  hasMore: boolean;
};

const EMPTY_COMMUNITY: CommunityContributionRequestsState = { enabled: null, requests: [], loading: true, loadingMore: false, error: '', hasMore: false };

/**
 * Open contribution requests from projects linked to one Community (contribution_community_list), for its members.
 * A refusal because the caller is not a member (or the Community is gone) reads as switched off: the section hides.
 */
export function useCommunityContributionRequests(communityId: string, refreshKey: number = 0) {
  const [state, setState] = useState<CommunityContributionRequestsState>(EMPTY_COMMUNITY);
  const cursor = useRef<string | null>(null);
  const generation = useRef(0);

  const reload = useCallback(async (): Promise<void> => {
    const request = ++generation.current;
    setState((previous) => ({ ...previous, loading: true, error: '' }));
    try {
      const result = await contributionClientService.listForCommunity(communityId);
      if (generation.current !== request) return;
      if (!result.enabled) { cursor.current = null; setState({ ...EMPTY_COMMUNITY, enabled: false, loading: false }); return; }
      cursor.current = result.cursor;
      setState({ enabled: true, requests: result.requests, loading: false, loadingMore: false, error: '', hasMore: result.cursor !== null });
    } catch (failure: unknown) {
      if (generation.current !== request) return;
      if (contributionClientService.isNoAccess(failure)) { cursor.current = null; setState({ ...EMPTY_COMMUNITY, enabled: false, loading: false }); return; }
      console.error('[useCommunityContributionRequests.reload] Error:', failure);
      setState((previous) => ({ ...previous, loading: false, error: 'Help-wanted requests could not be loaded. Try again.' }));
    }
  }, [communityId]);

  useEffect(() => { void reload(); }, [reload, refreshKey]);

  const loadMore = useCallback(async (): Promise<void> => {
    const from = cursor.current;
    if (!from) return;
    const request = generation.current;
    setState((previous) => ({ ...previous, loadingMore: true, error: '' }));
    try {
      const result = await contributionClientService.listForCommunity(communityId, from);
      if (generation.current !== request || !result.enabled) return;
      cursor.current = result.cursor;
      setState((previous) => ({ ...previous, loadingMore: false, hasMore: result.cursor !== null, requests: mergeById(previous.requests, result.requests) }));
    } catch (failure: unknown) {
      console.error('[useCommunityContributionRequests.loadMore] Error:', failure);
      if (generation.current === request) setState((previous) => ({ ...previous, loadingMore: false, error: 'More requests could not be loaded.' }));
    }
  }, [communityId]);

  const offer = useCallback(async (target: ProjectContributionCommunityRequest, message: string): Promise<void> => {
    await contributionClientService.offer(target.projectId, target.id, message);
    await reload();
  }, [reload]);

  const withdraw = useCallback(async (target: ProjectContributionCommunityRequest): Promise<void> => {
    await contributionClientService.withdraw(target.projectId, target.id);
    await reload();
  }, [reload]);

  return { ...state, reload, loadMore, offer, withdraw };
}
