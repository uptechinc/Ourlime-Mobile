import { useCallback, useEffect, useState } from 'react';
import { projectOperationsService } from '@/lib/services/ProjectOperationsService';
import { projectService } from '@/lib/services/ProjectService';
import type { ProjectDeliverable, ProjectEmailInvitation, ProjectModuleFlags, ProjectStakeholder } from '@/lib/types/project';
import { settleAll } from '@/lib/utils/settleAll';

type ProjectRecordsInput = { projectId: string; isMember: boolean; modules: ProjectModuleFlags; canInvite: boolean; isShowingPeople: boolean };
const NO_NAMES: { [userId: string]: string } = {};

/** Records that are read once rather than live: deliverables and clients when their module is on, and invitations sent by email. */
export function useProjectRecords({ projectId, isMember, modules, canInvite, isShowingPeople }: ProjectRecordsInput) {
  const [deliverables, setDeliverables] = useState<ProjectDeliverable[]>([]);
  const [isLoadingDeliverables, setIsLoadingDeliverables] = useState(false);
  const [deliverablesError, setDeliverablesError] = useState('');
  const [stakeholders, setStakeholders] = useState<ProjectStakeholder[]>([]);
  const [stakeholderNames, setStakeholderNames] = useState(NO_NAMES);
  const [emailInvitations, setEmailInvitations] = useState<ProjectEmailInvitation[]>([]);

  const loadDeliverables = useCallback(async (): Promise<void> => {
    if (!isMember || !modules.deliverables) { setDeliverables([]); return; }
    setIsLoadingDeliverables(true);
    setDeliverablesError('');
    try {
      setDeliverables(await projectOperationsService.listDeliverables(projectId));
    } catch (error: unknown) {
      console.warn('[useProjectRecords.loadDeliverables] Error:', error instanceof Error ? error.message : 'not loaded');
      setDeliverablesError('Deliverables could not be loaded. Try again.');
    } finally {
      setIsLoadingDeliverables(false);
    }
  }, [isMember, modules.deliverables, projectId]);

  const loadStakeholders = useCallback(async (): Promise<void> => {
    if (!isMember || !modules.stakeholders) { setStakeholders([]); return; }
    try {
      const list = await projectOperationsService.listStakeholders(projectId);
      setStakeholders(list);
      const names = await settleAll(list.map((stakeholder) => projectOperationsService.displayName(stakeholder.uid)));
      setStakeholderNames(Object.fromEntries(list.map((stakeholder, index) => {
        const name = names[index];
        return [stakeholder.uid, name.status === 'fulfilled' ? name.value : 'Ourlime member'];
      })));
    } catch (error: unknown) {
      console.warn('[useProjectRecords.loadStakeholders] Error:', error instanceof Error ? error.message : 'not loaded');
    }
  }, [isMember, modules.stakeholders, projectId]);

  const loadEmailInvitations = useCallback(async (): Promise<void> => {
    if (!canInvite) { setEmailInvitations([]); return; }
    try {
      setEmailInvitations(await projectService.listEmailInvites(projectId));
    } catch (error: unknown) {
      console.warn('[useProjectRecords.loadEmailInvitations] Error:', error instanceof Error ? error.message : 'not loaded');
    }
  }, [canInvite, projectId]);

  useEffect(() => { void loadDeliverables(); }, [loadDeliverables]);
  useEffect(() => { void loadStakeholders(); }, [loadStakeholders]);
  useEffect(() => { if (isShowingPeople) void loadEmailInvitations(); }, [isShowingPeople, loadEmailInvitations]);

  return { deliverables, isLoadingDeliverables, deliverablesError, loadDeliverables, stakeholders, stakeholderNames, loadStakeholders, emailInvitations, loadEmailInvitations };
}
