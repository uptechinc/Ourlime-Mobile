import { useCallback, useRef, useState } from 'react';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';
import type { ProjectResourceLibrary, ProjectResourceLibraryInput } from '@/lib/types/projectResources';

/** The signed-in owner's resource library (EPROJECTS_RESOURCE_LIBRARY). Loaded only when the owner opens it. */
export function useProjectResourceLibrary() {
  const [library, setLibrary] = useState<ProjectResourceLibrary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<symbol | null>(null);

  const request = useCallback(async (input: ProjectResourceLibraryInput): Promise<boolean> => {
    if (pending.current) return false;
    const operation = Symbol();
    pending.current = operation;
    setBusy(true);
    setError('');
    try {
      const { data } = await httpsCallable<ProjectResourceLibraryInput, ProjectResourceLibrary>(getFunctions(app), 'manageProjectResources')(input);
      if (pending.current !== operation) return false;
      setLibrary(data);
      return true;
    } catch (cause: unknown) {
      if (pending.current === operation) {
        console.error('[useProjectResourceLibrary] Error:', cause);
        if (input.action === 'library_get') setLibrary(null);
        setError(cause instanceof Error ? cause.message : 'Unable to update your resource library.');
      }
      return false;
    } finally {
      if (pending.current === operation) {
        pending.current = null;
        setBusy(false);
      }
    }
  }, []);

  const load = useCallback(() => request({ action: 'library_get' }), [request]);
  return { library, busy, error, request, load };
}
