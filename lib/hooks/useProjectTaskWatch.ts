import { useEffect, useRef, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { getFunctions } from 'firebase/functions';
import { app, auth } from '@/lib/firebaseConfig';
import { nativeSessionService } from '@/lib/services/NativeSessionService';

type TaskWatchInput = { projectId: string; taskId: string; watching?: boolean };

async function requestWatch(input: TaskWatchInput): Promise<boolean> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in to watch this task.');
  await nativeSessionService.ensure(uid);
  const result = await httpsCallable<TaskWatchInput, { watching: boolean }>(getFunctions(app), 'manageProjectTaskWatch', { timeout: 15_000 })(input);
  nativeSessionService.assertOwner(uid);
  return result.data.watching;
}

export function useProjectTaskWatch(projectId: string, taskId: string) {
  const [watching, setWatching] = useState<boolean | null>(null);
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const live = useRef(false);
  const running = useRef(false);

  useEffect(() => {
    live.current = true;
    let current = true;
    void requestWatch({ projectId, taskId }).then((result) => { if (current) setWatching(result); })
      .catch((cause: unknown) => { if (current) setError(cause instanceof Error ? cause.message : 'Could not load task watch.'); });
    return () => { current = false; live.current = false; };
  }, [projectId, taskId, refresh]);

  async function toggle() {
    if (running.current || watching === null) return;
    running.current = true;
    setError('');
    setWorking(true);
    try {
      const next = await requestWatch({ projectId, taskId, watching: !watching });
      if (live.current) setWatching(next);
    } catch (cause: unknown) {
      if (live.current) setError(cause instanceof Error ? cause.message : 'Could not update task watch.');
    } finally {
      running.current = false;
      if (live.current) setWorking(false);
    }
  }

  const retry = () => { setError(''); setRefresh((value) => value + 1); };
  return { watching, working, error, retry, toggle };
}
