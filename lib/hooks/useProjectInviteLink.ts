import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner-native';
import { projectWorkErrorMessage, projectWorkService } from '@/lib/services/ProjectWorkService';
import type { ProjectInviteLink } from '@/lib/types/projectWork';

type InviteLinkState = {
  link: ProjectInviteLink | null;
  error: string;
  isSaving: boolean;
  retry: () => void;
  change: (patch: Partial<Pick<ProjectInviteLink, 'enabled' | 'role'>>) => Promise<void>;
  reset: () => Promise<void>;
};

/** The project's invite link: on or off, and the role people get. Changes show at once and go back when refused. */
export function useProjectInviteLink(projectId: string): InviteLinkState {
  const [link, setLink] = useState<ProjectInviteLink | null>(null);
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setError('');
    projectWorkService.inviteLink(projectId)
      .then((loaded) => { if (active) setLink(loaded); })
      .catch((cause: unknown) => { if (active) setError(projectWorkErrorMessage(cause, 'The invite link could not be loaded.')); });
    return () => { active = false; };
  }, [attempt, projectId]);

  const save = useCallback(async (next: ProjectInviteLink, isReset: boolean): Promise<void> => {
    const before = link;
    setLink(next);
    setIsSaving(true);
    try {
      setLink(await projectWorkService.setInviteLink(projectId, next, isReset));
      if (isReset) toast.success('New link made. The old one no longer works.');
    } catch (cause: unknown) {
      setLink(before);
      toast.error(projectWorkErrorMessage(cause, 'The invite link was not changed.'));
    } finally {
      setIsSaving(false);
    }
  }, [link, projectId]);

  return {
    link, error, isSaving,
    retry: useCallback(() => setAttempt((count) => count + 1), []),
    change: async (patch) => { if (link && !isSaving) await save({ ...link, ...patch }, false); },
    reset: async () => { if (link && !isSaving) await save(link, true); },
  };
}
