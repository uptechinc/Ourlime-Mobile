import { useCallback, useEffect, useRef, useState } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';
import type { ProjectAvailability, ProjectAvailabilityInput } from '@/lib/types/projectAvailability';
import { withCleanup } from '@/lib/utils/withCleanup';

export function useProjectAvailability(projectId: string, userId: string) {
  const [availability, setAvailability] = useState<ProjectAvailability | null>(null);
  const [hours, setHours] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const generation = useRef(0);
  const running = useRef(false);
  const read = useRef<{ projectId: string; promise: Promise<ProjectAvailability> } | null>(null);

  const request = useCallback(async (input: ProjectAvailabilityInput) => {
    if (running.current) return;
    running.current = true;
    const next = ++generation.current;
    setBusy(true);
    setSaved(false);
    setError('');
    try {
      const fetchData = () => httpsCallable<ProjectAvailabilityInput, ProjectAvailability>(getFunctions(app), 'manageProjectAvailability')(input).then(({ data }) => data);
      let promise: Promise<ProjectAvailability>;
      if (input.action !== 'get') promise = fetchData();
      else if (read.current?.projectId === projectId) promise = read.current.promise;
      else {
        promise = withCleanup(fetchData(), () => { if (read.current?.promise === promise) read.current = null; });
        read.current = { projectId, promise };
      }
      const value = await promise;
      if (next !== generation.current) return;
      setAvailability(value);
      const own = value.weeklyHours[userId];
      setHours(typeof own === 'number' ? String(own) : '');
      setSaved(input.action === 'save');
    } catch (cause: unknown) {
      if (next !== generation.current) return;
      if (input.action === 'get') setAvailability(null);
      setError(cause instanceof Error ? cause.message : 'Could not load availability.');
    } finally {
      if (next === generation.current) {
        running.current = false;
        setBusy(false);
      }
    }
  }, [projectId, userId]);

  const reload = useCallback(() => request({ action: 'get', projectId }), [projectId, request]);
  useEffect(() => {
    void reload();
    return () => { generation.current += 1; running.current = false; };
  }, [reload]);

  const save = () => {
    if (!availability) return;
    const input = hours.trim();
    if (input && (!/^\d{1,3}$/.test(input) || Number(input) > 168)) {
      setError('Enter a whole number from 0 to 168, or clear the field.');
      return;
    }
    void request({ action: 'save', projectId, expectedRevision: availability.myRevision, weeklyHours: input ? Number(input) : null });
  };
  const clear = () => {
    if (availability) void request({ action: 'save', projectId, expectedRevision: availability.myRevision, weeklyHours: null });
  };
  return { availability, hours, setHours: (value: string) => { setHours(value); setSaved(false); }, busy, error, saved, reload, save, clear };
}
