import { useCallback } from 'react';
import { toast } from 'sonner-native';
import { projectWorkErrorMessage, projectWorkService } from '@/lib/services/ProjectWorkService';

/** Invites one person (user ID, @username or email) to a project as a member and says what happened. */
export function useProjectInvite(projectId: string): (target: string, name: string) => Promise<boolean> {
  return useCallback(async (target, name) => {
    try {
      const [outcome] = await projectWorkService.invite(projectId, [target], 'member');
      if (!outcome || outcome.status === 'failed') {
        toast.error(outcome?.reason || `${name} could not be invited.`);
        return false;
      }
      toast.success(outcome.status === 'already_member' ? `${name} is already in this project.` : outcome.status === 'already_invited' ? `${name} is already invited.` : `Invited ${name}.`);
      return true;
    } catch (error: unknown) {
      toast.error(projectWorkErrorMessage(error, `${name} could not be invited.`));
      return false;
    }
  }, [projectId]);
}
