import { useCallback, useEffect, useRef, useState } from 'react';
import { projectService } from '@/lib/services/ProjectService';
import type { ActiveTaskTimer, ProjectLoadError, ProjectRecord } from '@/lib/types/project';

type ProjectScreenInput = { projectId: string; userId: string | null | undefined };

/**
 * One project for its screen: the copy on the phone at once, then the live record. Asking the server once more only
 * finds out why there is nothing to show; the screen never waits for it when it has a copy.
 */
export function useProjectScreen({ projectId, userId }: ProjectScreenInput) {
  const [project, setProject] = useState<ProjectRecord | null>(() => projectService.getCachedProject(projectId));
  const [loadError, setLoadError] = useState<ProjectLoadError | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [activeTimer, setActiveTimer] = useState<ActiveTaskTimer | null>(null);
  const requestRef = useRef(0);
  const isLiveRef = useRef(false);

  useEffect(() => {
    if (!projectId || !userId) return;
    return projectService.subscribeToProject(projectId, (updated) => {
      isLiveRef.current = true;
      setProject(updated); setLoadError(null); setIsLoading(false);
    }, (error) => {
      requestRef.current += 1;
      isLiveRef.current = false;
      setProject(null); setIsLoading(false); setIsRefreshing(false);
      setLoadError(projectService.classifyLoadError(error));
    });
  }, [projectId, userId]);

  const load = useCallback(async (): Promise<void> => {
    if (!projectId || !userId) return;
    const request = ++requestRef.current;
    try {
      const { project: loaded } = await projectService.getProject(projectId);
      if (request !== requestRef.current) return;
      // The live record is at least as new as this answer; only the owner's name is read here.
      setProject((current) => (isLiveRef.current && current ? { ...current, ownerName: loaded.ownerName } : loaded));
      setLoadError(null);
    } catch (error: unknown) {
      if (request !== requestRef.current) return;
      const reason = projectService.classifyLoadError(error);
      if (reason === 'permission-denied' || reason === 'not-found') setProject(null);
      setLoadError(reason);
    } finally {
      if (request === requestRef.current) { setIsLoading(false); setIsRefreshing(false); }
    }
  }, [projectId, userId]);

  useEffect(() => {
    void load();
    return () => { requestRef.current += 1; };
  }, [load]);

  useEffect(() => {
    if (!projectId || !userId) return;
    return projectService.subscribeToActiveTimer((timer) => setActiveTimer(timer?.projectId === projectId ? timer : null));
  }, [projectId, userId]);

  return {
    project, loadError, isLoading, isRefreshing, activeTimer,
    /** Shows a change the server accepted before the live record says so. */
    patchProject: useCallback((updates: Partial<ProjectRecord>): void => setProject((current) => (current ? { ...current, ...updates } : current)), []),
    refresh: useCallback((): void => { setIsRefreshing(true); void load(); }, [load]),
    /** Reads the project again without a spinner. */
    reload: load,
    retry: useCallback((): void => { setIsLoading(true); setLoadError(null); void load(); }, [load]),
  };
}
