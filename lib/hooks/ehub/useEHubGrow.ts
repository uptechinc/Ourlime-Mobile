import { useCallback, useEffect, useState } from 'react';
import { usePageAccess } from '@/lib/contexts/PageAccessContext';
import { useEHubFeatures } from '@/lib/hooks/ehub/useEHubFeatures';
import { eHubGrowService } from '@/lib/services/EHubGrowService';
import type { EHubFollowedStore, EHubProviderGrow, EHubSellerGrow, EHubSellerGrowRequest, EHubShowcaseDecisionRequest, EHubShowcaseReview } from '@/lib/types/ehubGrow';
import { withCleanup } from '@/lib/utils/withCleanup';

const readError = (error: unknown, fallback: string): string => (error instanceof Error && error.message ? error.message : fallback);

/** One in-flight load per provider and viewer, so the follow button and the showcase list share a request. */
const providerLoads = new Map<string, Promise<EHubProviderGrow>>();

function loadProviderGrow(providerId: string, viewerId: string, force: boolean): Promise<EHubProviderGrow> {
  const key = `${providerId}:${viewerId}`;
  const existing = providerLoads.get(key);
  if (existing && !force) return existing;
  const load = eHubGrowService.getProviderGrow(providerId).catch((error: unknown) => {
    providerLoads.delete(key);
    throw error;
  });
  providerLoads.set(key, load);
  return load;
}

export type EHubProviderGrowState = {
  enabled: boolean;
  isLoading: boolean;
  error: string | null;
  data: EHubProviderGrow | null;
  isSignedIn: boolean;
  reload: () => void;
  setFollowing: (following: boolean) => void;
};

/** A provider profile's Grow data; nothing is requested while EHUB_GROW_SHOWCASES is off. */
export function useEHubProviderGrow(providerId: string): EHubProviderGrowState {
  const { features, ready } = useEHubFeatures();
  const { profile, loading: profileLoading } = usePageAccess();
  const viewerId = profile?.uid ?? '';
  const [data, setData] = useState<EHubProviderGrow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const enabled = ready && features.growShowcases;

  useEffect(() => {
    if (!enabled || profileLoading || !providerId) return;
    let active = true;
    setIsLoading(true);
    setError(null);
    void withCleanup(loadProviderGrow(providerId, viewerId, attempt > 0)
      .then((result) => { if (active) setData(result); })
      .catch((loadError: unknown) => {
        console.error('[useEHubProviderGrow] Error:', readError(loadError, 'Unknown error'));
        if (active) setError(readError(loadError, 'Unable to load showcases.'));
      }), () => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [attempt, enabled, profileLoading, providerId, viewerId]);

  const setFollowing = useCallback((following: boolean) => {
    setData((current) => {
      if (!current) return current;
      const next = { ...current, following };
      providerLoads.set(`${providerId}:${viewerId}`, Promise.resolve(next));
      return next;
    });
  }, [providerId, viewerId]);

  return { enabled, isLoading: enabled && (isLoading || profileLoading), error, data, isSignedIn: Boolean(profile), reload: () => setAttempt((value) => value + 1), setFollowing };
}

/** The storefronts the signed-in member follows. */
export function useEHubFollowedStores(): {
  enabled: boolean; ready: boolean; isSignedIn: boolean; stores: EHubFollowedStore[]; isLoading: boolean; error: string | null;
  reload: () => void; unfollow: (store: EHubFollowedStore) => Promise<void>;
} {
  const { features, ready } = useEHubFeatures();
  const { profile, loading: profileLoading } = usePageAccess();
  const [stores, setStores] = useState<EHubFollowedStore[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);
  const enabled = ready && features.growShowcases;
  const viewerId = profile?.uid ?? '';

  useEffect(() => {
    if (!enabled || profileLoading) return;
    if (!viewerId) { setIsLoading(false); return; }
    let active = true;
    setIsLoading(true);
    setError(null);
    void withCleanup(eHubGrowService.listFollowedStores()
      .then((result) => { if (active) setStores(result); })
      .catch((loadError: unknown) => {
        console.error('[useEHubFollowedStores] Error:', readError(loadError, 'Unknown error'));
        if (active) setError(readError(loadError, 'Unable to load the storefronts you follow.'));
      }), () => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [attempt, enabled, profileLoading, viewerId]);

  const unfollow = useCallback(async (store: EHubFollowedStore): Promise<void> => {
    await eHubGrowService.setFollow('unfollow', { storeId: store.storeId });
    providerLoads.clear();
    setStores((current) => current.filter((item) => item.storeId !== store.storeId));
  }, []);

  return { enabled, ready: ready && !profileLoading, isSignedIn: Boolean(profile), stores, isLoading, error, reload: () => setAttempt((value) => value + 1), unfollow };
}

/** The Grow panel of one of the owner's storefronts. */
export function useEHubSellerGrow(storeId: string): {
  enabled: boolean; data: EHubSellerGrow | null; isLoading: boolean; error: string | null; reload: () => void;
  run: (body: EHubSellerGrowRequest) => Promise<void>; isWorking: boolean;
} {
  const { features, ready } = useEHubFeatures();
  const [data, setData] = useState<EHubSellerGrow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isWorking, setIsWorking] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const enabled = ready && features.growShowcases;

  useEffect(() => {
    if (!enabled || !storeId) return;
    let active = true;
    setIsLoading(true);
    setError(null);
    void withCleanup(eHubGrowService.getSellerGrow(storeId)
      .then((result) => { if (active) setData(result); })
      .catch((loadError: unknown) => {
        console.error('[useEHubSellerGrow] Error:', readError(loadError, 'Unknown error'));
        if (active) setError(readError(loadError, 'Unable to load Grow settings.'));
      }), () => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [attempt, enabled, storeId]);

  const run = useCallback(async (body: EHubSellerGrowRequest): Promise<void> => {
    setIsWorking(true);
    try {
      setData(await eHubGrowService.manageSellerGrow(body));
      providerLoads.clear();
    } finally {
      setIsWorking(false);
    }
  }, []);

  return { enabled, data, isLoading, error, reload: () => setAttempt((value) => value + 1), run, isWorking };
}

/** The Communities the signed-in member owns or administers, with their showcase requests. */
export function useEHubShowcaseReview(): {
  enabled: boolean; ready: boolean; isSignedIn: boolean; data: EHubShowcaseReview | null; isLoading: boolean; error: string | null;
  reload: () => void; decide: (body: EHubShowcaseDecisionRequest) => Promise<void>; isWorking: boolean;
} {
  const { features, ready } = useEHubFeatures();
  const { profile, loading: profileLoading } = usePageAccess();
  const [data, setData] = useState<EHubShowcaseReview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isWorking, setIsWorking] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const enabled = ready && features.growShowcases;
  const viewerId = profile?.uid ?? '';

  useEffect(() => {
    if (!enabled || profileLoading) return;
    if (!viewerId) { setIsLoading(false); return; }
    let active = true;
    setIsLoading(true);
    setError(null);
    void withCleanup(eHubGrowService.getShowcaseReview()
      .then((result) => { if (active) setData(result); })
      .catch((loadError: unknown) => {
        console.error('[useEHubShowcaseReview] Error:', readError(loadError, 'Unknown error'));
        if (active) setError(readError(loadError, 'Unable to load showcase requests.'));
      }), () => { if (active) setIsLoading(false); });
    return () => { active = false; };
  }, [attempt, enabled, profileLoading, viewerId]);

  const decide = useCallback(async (body: EHubShowcaseDecisionRequest): Promise<void> => {
    setIsWorking(true);
    try {
      setData(await eHubGrowService.decideShowcase(body));
      providerLoads.clear();
    } finally {
      setIsWorking(false);
    }
  }, []);

  return { enabled, ready: ready && !profileLoading, isSignedIn: Boolean(profile), data, isLoading, error, reload: () => setAttempt((value) => value + 1), decide, isWorking };
}
