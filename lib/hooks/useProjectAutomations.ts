import { useCallback, useEffect, useRef, useState } from 'react';
import { projectAutomationService, type ProjectAutomationState } from '@/lib/services/ProjectAutomationService';
import type { ProjectAutomationRuleId } from '@/lib/types/project';

export type ProjectAutomationsHook = {
  /** null while the first read is in flight. */
  state: ProjectAutomationState | null;
  error: string | null;
  pending: ProjectAutomationRuleId | null;
  reload: () => Promise<void>;
  setRule: (rule: ProjectAutomationRuleId, enabled: boolean) => Promise<void>;
};

/** Server-run automations for one project (settings; website lib/hooks/useProjectAutomations.ts). One read per open. */
export function useProjectAutomations(projectId: string): ProjectAutomationsHook {
  const [state, setState] = useState<ProjectAutomationState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<ProjectAutomationRuleId | null>(null);
  const current = useRef(projectId);

  const reload = useCallback(async () => {
    current.current = projectId;
    setError(null);
    try {
      const next = await projectAutomationService.load(projectId);
      if (current.current === projectId) setState(next);
    } catch (failure: unknown) {
      console.error('[useProjectAutomations.reload] Error:', failure);
      if (current.current === projectId) setError(failure instanceof Error ? failure.message : 'Automations could not be loaded.');
    }
  }, [projectId]);

  useEffect(() => { setState(null); void reload(); }, [reload]);

  const setRule = useCallback(async (rule: ProjectAutomationRuleId, enabled: boolean) => {
    if (!state || state.state !== 'ready') return;
    setPending(rule);
    try {
      const view = await projectAutomationService.update(projectId, state.view.revision, { [rule]: enabled });
      setState({ state: 'ready', view, canManage: state.canManage });
    } catch (failure: unknown) {
      // A stale revision (someone else changed the settings) reloads, so the next try uses the current state.
      void reload();
      throw failure;
    } finally {
      setPending(null);
    }
  }, [projectId, reload, state]);

  return { state, error, pending, reload, setRule };
}
