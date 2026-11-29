import { useCallback, useEffect, useRef, useState } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';
import type {
  ProjectAllocationConsent, ProjectAllocationInput, ProjectAllocationView,
} from '@/lib/types/projectAvailability';

const call = <T>(input: ProjectAllocationInput) => httpsCallable<ProjectAllocationInput, T>(getFunctions(app), 'manageProjectAvailability')(input).then(({ data }) => data);

/**
 * EPROJECTS_CROSS_PROJECT_AVAILABILITY in one project's workload: the caller's own consent and, for managers, the
 * consenting members' totals elsewhere. Does nothing until `enabled` (the server's features flag) is true.
 */
export function useProjectAllocation(projectId: string, enabled: boolean) {
  const [consent, setConsent] = useState<ProjectAllocationConsent | null>(null);
  const [view, setView] = useState<ProjectAllocationView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const generation = useRef(0);

  const load = useCallback(async () => {
    const current = ++generation.current;
    setBusy(true);
    setError('');
    try {
      const next = await call<ProjectAllocationConsent>({ action: 'allocation_get', projectId });
      if (current !== generation.current) return;
      setConsent(next);
      const totals = next.canView ? await call<ProjectAllocationView>({ action: 'allocation_view', projectId }) : null;
      if (current !== generation.current) return;
      setView(totals);
    } catch (cause: unknown) {
      if (current !== generation.current) return;
      console.error('[useProjectAllocation] Error:', cause);
      setConsent(null);
      setView(null);
      setError(cause instanceof Error ? cause.message : 'Could not load hours shared across projects.');
    } finally {
      if (current === generation.current) setBusy(false);
    }
  }, [projectId]);

  useEffect(() => {
    if (enabled) void load();
    else { generation.current += 1; setConsent(null); setView(null); setError(''); setBusy(false); }
    return () => { generation.current += 1; };
  }, [enabled, load]);

  const setShared = async (shared: boolean) => {
    if (!consent || busy) return;
    const current = ++generation.current;
    setBusy(true);
    setError('');
    try {
      const next = await call<ProjectAllocationConsent>({ action: 'allocation_consent', projectId, shared, expectedRevision: consent.revision });
      if (current !== generation.current) return;
      setConsent(next);
      if (next.canView) setView(await call<ProjectAllocationView>({ action: 'allocation_view', projectId }));
    } catch (cause: unknown) {
      if (current !== generation.current) return;
      console.error('[useProjectAllocation] Error:', cause);
      setError(cause instanceof Error ? cause.message : 'Could not change your sharing choice.');
    } finally {
      if (current === generation.current) setBusy(false);
    }
  };

  return { consent, view, busy, error, reload: load, setShared };
}
