import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner-native';
import { projectMyWorkService } from '@/lib/services/ProjectMyWorkService';
import { projectResourceService } from '@/lib/services/ProjectResourceService';
import { isUnclearFailure, projectWorkErrorMessage, projectWorkService } from '@/lib/services/ProjectWorkService';
import type { ProjectWorkResult } from '@/lib/types/projectWork';

export type ProjectJoinState =
  | { status: 'loading' }
  | { status: 'ready'; project: ProjectWorkResult['invite_link_preview'] }
  /** The link was turned off or reset, or the project is closed. */
  | { status: 'closed'; message: string }
  | { status: 'error'; message: string };

/** One invite link: what it leads to, and joining. */
export function useProjectJoin(token: string, userId: string, onJoined: (projectId: string) => void) {
  const [state, setState] = useState<ProjectJoinState>({ status: 'loading' });
  const [isJoining, setIsJoining] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    if (!token) { setState({ status: 'closed', message: '' }); return; }
    let active = true;
    setState({ status: 'loading' });
    projectWorkService.previewInviteLink(token)
      .then((project) => { if (active) setState({ status: 'ready', project }); })
      .catch((error: unknown) => {
        if (active) setState({ status: isUnclearFailure(error) ? 'error' : 'closed', message: projectWorkErrorMessage(error, 'This link could not be opened.') });
      });
    return () => { active = false; };
  }, [attempt, token, userId]);

  const join = useCallback(async (): Promise<void> => {
    if (state.status !== 'ready' || isJoining) return;
    if (state.project.alreadyMember) { onJoined(state.project.projectId); return; }
    setIsJoining(true);
    try {
      const projectId = await projectWorkService.joinInviteLink(token);
      toast.success(`You joined ${state.project.name}`);
      void projectResourceService.refresh(userId, true);
      void projectMyWorkService.refresh();
      onJoined(projectId);
    } catch (error: unknown) {
      if (isUnclearFailure(error)) toast.error(projectWorkErrorMessage(error, 'You could not join. Try again.'));
      else setState({ status: 'closed', message: projectWorkErrorMessage(error, 'This link no longer works.') });
    } finally {
      setIsJoining(false);
    }
  }, [isJoining, onJoined, state, token, userId]);
  return { state, isJoining, join, retry: useCallback(() => setAttempt((count) => count + 1), []) };
}
