import { useCallback, useEffect, useRef, useState } from 'react';
import { projectLifecycleImpactService } from '@/lib/services/ProjectLifecycleImpactService';
import type { LifecycleImpactState } from '@/lib/types/projectLifecycleImpact';

/**
 * The project's Round 3 feature state (cancellation approval, learning context, impact publication), shared by every
 * component on the project screen (same contract as the website hook). `state` is null while the first read is in
 * flight; afterwards it is always set (every feature off when the server does not offer them). `refreshKey` reads it
 * again when it changes after mounting.
 */
export function useProjectLifecycleImpact(projectId: string | undefined, refreshKey = '') {
  const [state, setState] = useState<LifecycleImpactState | null>(() => (projectId ? projectLifecycleImpactService.cached(projectId) : null));
  const lastKey = useRef<string | null>(null);

  useEffect(() => {
    if (!projectId) { setState(null); return; }
    let active = true;
    const unsubscribe = projectLifecycleImpactService.subscribe(projectId, (next) => { if (active) setState(next); });
    setState(projectLifecycleImpactService.cached(projectId));
    const force = lastKey.current !== null && lastKey.current !== refreshKey;
    lastKey.current = refreshKey;
    void projectLifecycleImpactService.state(projectId, force).then((next) => { if (active) setState(next); });
    return () => { active = false; unsubscribe(); };
  }, [projectId, refreshKey]);

  const refresh = useCallback(async () => {
    if (projectId) await projectLifecycleImpactService.refresh(projectId);
  }, [projectId]);

  return { state, refresh };
}
