import { useCallback, useEffect, useRef, useState } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';
import type { ProjectResourceInput, ProjectResourceSchedule } from '@/lib/types/projectResources';

export function useProjectResourceSchedule(projectId: string, date: string) {
  const [schedule, setSchedule] = useState<ProjectResourceSchedule | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const pending = useRef<symbol | null>(null);
  const request = useCallback(async (input: ProjectResourceInput): Promise<boolean> => {
    if (pending.current) return false;
    const operation = Symbol();
    pending.current = operation;
    setBusy(true);
    setError('');
    try {
      const { data } = await httpsCallable<ProjectResourceInput, ProjectResourceSchedule>(getFunctions(app), 'manageProjectResources')({ ...input, rangeVersion: 1, quantityVersion: 1, includeInventory: true });
      if (pending.current !== operation) return false;
      setSchedule((previous) => input.action === 'save_inventory' && previous?.date === data.date
        ? { ...previous, inventory: data.inventory, overCapacity: previous.revision === data.revision ? data.overCapacity : previous.overCapacity } : data);
      return true;
    } catch (cause: unknown) {
      if (pending.current === operation) {
        if (input.action === 'get') setSchedule(null);
        setError(cause instanceof Error ? cause.message : 'Unable to update resource reservations.');
      }
      return false;
    } finally {
      if (pending.current === operation) {
        pending.current = null;
        setBusy(false);
      }
    }
  }, []);

  const reload = useCallback(() => request({ action: 'get', projectId, date }), [projectId, date, request]);
  useEffect(() => {
    void reload();
    return () => { pending.current = null; };
  }, [reload]);

  const current = schedule?.date === date ? schedule : null;
  return { schedule: current, busy, error, request, reload };
}
