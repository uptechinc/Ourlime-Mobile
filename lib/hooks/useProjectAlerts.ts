import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner-native';
import { deviceTimeZone, projectWorkErrorMessage, projectWorkService } from '@/lib/services/ProjectWorkService';
import type { ProjectAlertSettings } from '@/lib/types/projectWork';

type ProjectAlerts = { settings: ProjectAlertSettings | null; error: string; retry: () => void; change: (patch: Partial<ProjectAlertSettings>) => Promise<void> };

/** When this person hears about their own tasks. Each change is saved at once, one after the other. */
export function useProjectAlerts(): ProjectAlerts {
  const [settings, setSettings] = useState<ProjectAlertSettings | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const latest = useRef<ProjectAlertSettings | null>(null);
  const saved = useRef<ProjectAlertSettings | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  useEffect(() => {
    let active = true;
    setError('');
    projectWorkService.alerts()
      .then((loaded) => { if (active) { latest.current = loaded; saved.current = loaded; setSettings(loaded); } })
      .catch((cause: unknown) => { if (active) setError(projectWorkErrorMessage(cause, 'Your alerts could not be loaded.')); });
    return () => { active = false; };
  }, [attempt]);

  const change = useCallback(async (patch: Partial<ProjectAlertSettings>): Promise<void> => {
    if (!latest.current) return;
    const next = { ...latest.current, ...patch, timeZone: deviceTimeZone() };
    latest.current = next;
    setSettings(next);
    queue.current = queue.current.then(async () => {
      try {
        saved.current = await projectWorkService.saveAlerts(next);
      } catch (cause: unknown) {
        // A later choice is still to be saved: leave that one on screen.
        if (latest.current === next) { latest.current = saved.current; setSettings(saved.current); }
        toast.error(projectWorkErrorMessage(cause, 'Your alerts were not saved.'));
      }
    });
    await queue.current;
  }, []);
  return { settings, error, retry: useCallback(() => setAttempt((count) => count + 1), []), change };
}
