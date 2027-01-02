import { useCallback, useEffect, useRef, useState } from 'react';
import type { TaskGroup, TaskGroupBy } from '@/lib/services/ProjectTaskGroupRules';
import { DEFAULT_VIEW_PREFERENCES, projectViewPreferenceService, type ProjectViewId, type ProjectViewPreferences } from '@/lib/services/ProjectViewPreferenceService';
import type { ProjectTaskFilter } from '@/lib/services/ProjectTaskFilterRules';
import type { TaskSortBy } from '@/lib/services/ProjectTaskOrderRules';

export type ProjectViewState = ProjectViewPreferences & {
  /** False until the last choice was read, so the wrong view never flashes. */
  isReady: boolean;
  setView: (view: ProjectViewId) => void;
  setGroupBy: (groupBy: TaskGroupBy) => void;
  setSortBy: (sortBy: TaskSortBy) => void;
  setFilter: (filter: ProjectTaskFilter) => void;
  /** Opens the list on exactly these tasks (dashboard numbers, overview links). */
  openFiltered: (filter: ProjectTaskFilter) => void;
  toggleFolded: (group: Pick<TaskGroup, 'key' | 'isFinished'>) => void;
};

/** How this person last looked at this project. A view named by a link wins over the remembered one, once. */
export function useProjectViewPreferences(userId: string, projectId: string, linkedView: ProjectViewId | null): ProjectViewState {
  const [preferences, setPreferences] = useState<ProjectViewPreferences>(DEFAULT_VIEW_PREFERENCES);
  const [isReady, setIsReady] = useState(false);
  const linkedViewRef = useRef(linkedView);
  const workViewRef = useRef<ProjectViewId>(DEFAULT_VIEW_PREFERENCES.view);

  useEffect(() => {
    let active = true;
    void projectViewPreferenceService.load(userId, projectId).then((stored) => {
      if (!active) return;
      workViewRef.current = stored.view;
      setPreferences(linkedViewRef.current ? { ...stored, view: linkedViewRef.current } : stored);
      setIsReady(true);
    });
    return () => { active = false; };
  }, [projectId, userId]);

  // A second link into the project while it is open.
  useEffect(() => {
    if (!linkedView || linkedView === linkedViewRef.current) return;
    linkedViewRef.current = linkedView;
    setPreferences((current) => ({ ...current, view: linkedView }));
  }, [linkedView]);

  useEffect(() => {
    if (!isReady) return;
    workViewRef.current = projectViewPreferenceService.workView(preferences.view) ?? workViewRef.current;
    void projectViewPreferenceService.save(userId, projectId, { ...preferences, view: workViewRef.current });
  }, [isReady, preferences, projectId, userId]);

  const change = useCallback((updates: Partial<ProjectViewPreferences>): void => setPreferences((current) => ({ ...current, ...updates })), []);
  return {
    ...preferences,
    isReady,
    setView: useCallback((view) => change({ view }), [change]),
    setGroupBy: useCallback((groupBy) => change({ groupBy }), [change]),
    setSortBy: useCallback((sortBy) => change({ sortBy }), [change]),
    setFilter: useCallback((filter) => change({ filter }), [change]),
    openFiltered: useCallback((filter) => change({ filter, view: 'list' }), [change]),
    toggleFolded: useCallback((group) => setPreferences((current) => ({
      ...current, folded: { ...current.folded, [projectViewPreferenceService.foldKey(current.groupBy, group)]: !projectViewPreferenceService.isFolded(current, group) },
    })), []),
  };
}
