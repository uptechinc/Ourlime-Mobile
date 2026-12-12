import { useCallback, useEffect, useRef, useState } from 'react';
import { communityWorkspaceErrorMessage, communityWorkspaceService } from '@/lib/services/CommunityWorkspaceService';
import type { CommunityWorkspaceOverview } from '@/lib/types/communityWorkspace';

/** The viewer's permissions plus the Community's modules, labels, visibility and rules. */
export function useCommunityWorkspaceOverview(communityId: string, enabled: boolean) {
  const [overview, setOverview] = useState<CommunityWorkspaceOverview | null>(null);
  const generation = useRef(0);
  const load = useCallback(async () => {
    if (!communityId || !enabled) return;
    const current = ++generation.current;
    try {
      const result = await communityWorkspaceService.call({ action: 'overview', communityId });
      if (generation.current === current) setOverview(result);
    } catch (error: unknown) {
      console.error('[useCommunityWorkspaceOverview] Error:', error instanceof Error ? error.message : 'overview failed');
    }
  }, [communityId, enabled]);
  useEffect(() => {
    void load();
    return () => { generation.current += 1; };
  }, [load]);
  return { overview, setOverview, reload: load };
}

/** Loads one workspace resource; `run` performs a change and (by default) reloads. */
export function useWorkspaceResource<TData>(loader: () => Promise<TData>, deps: ReadonlyArray<unknown>) {
  const [data, setData] = useState<TData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableLoader = useCallback(loader, deps);
  const load = useCallback(async () => {
    const current = ++generation.current;
    setIsLoading(true);
    try {
      const result = await stableLoader();
      if (generation.current === current) { setData(result); setError(null); }
    } catch (failure: unknown) {
      if (generation.current === current) setError(communityWorkspaceErrorMessage(failure));
    } finally {
      if (generation.current === current) setIsLoading(false);
    }
  }, [stableLoader]);
  useEffect(() => {
    void load();
    return () => { generation.current += 1; };
  }, [load]);
  const run = useCallback(async (change: () => Promise<unknown>, reload = true): Promise<boolean> => {
    setIsWorking(true);
    setError(null);
    try {
      await change();
      if (reload) await load();
      return true;
    } catch (failure: unknown) {
      setError(communityWorkspaceErrorMessage(failure));
      return false;
    } finally {
      setIsWorking(false);
    }
  }, [load]);
  return { data, setData, isLoading, isWorking, error, setError, reload: load, run };
}
