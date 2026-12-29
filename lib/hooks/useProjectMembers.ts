import { useEffect, useState } from 'react';
import { projectService } from '@/lib/services/ProjectService';
import type { TeamMember } from '@/lib/types/project';

/**
 * A project's people, live (invited ones included), starting from what the caller already has. Pass null to stop
 * listening, for example while a sheet is closed.
 */
export function useProjectMembers(projectId: string | null, initial: TeamMember[]): { members: TeamMember[]; error: string } {
  const [live, setLive] = useState<{ projectId: string; members: TeamMember[] } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!projectId) return;
    setError('');
    try {
      return projectService.subscribeToMembers(projectId, (members) => { setLive({ projectId, members }); setError(''); }, (cause) => setError(cause.message || 'People could not be loaded.'));
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'People could not be loaded.');
      return;
    }
  }, [projectId]);

  return { members: live && live.projectId === projectId ? live.members : initial, error };
}
