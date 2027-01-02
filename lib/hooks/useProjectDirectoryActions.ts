import { useState } from 'react';
import { toast } from 'sonner-native';
import type { ProjectCreateValues } from '@/components/projectManagement/ProjectCreateSheet';
import type { ProjectFormValues } from '@/components/projectManagement/ProjectFormSheet';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectMyWorkService } from '@/lib/services/ProjectMyWorkService';
import { projectService } from '@/lib/services/ProjectService';
import { projectWorkService } from '@/lib/services/ProjectWorkService';
import { projectTemplateService } from '@/lib/services/ProjectTemplateService';
import type { ProjectOutcomeInput, ProjectRecord, ProjectStatus } from '@/lib/types/project';
import { afterModalClose } from '@/lib/utils/afterModalClose';

export type ProjectDirectorySheet = { kind: 'menu' | 'edit' | 'status' | 'delete' | 'decline'; project: ProjectRecord } | { kind: 'create' } | null;
type Options = {
  /** Why projects cannot be changed right now; '' when they can. */
  blockedReason: string;
  refresh: () => Promise<void>;
  onCreated: (projectId: string, shouldInvite: boolean) => void;
};

/** What the Projects tab can do to a project: answer an invitation, create, edit, change its status and delete. */
export function useProjectDirectoryActions({ blockedReason, refresh, onCreated }: Options) {
  const [sheet, setSheet] = useState<ProjectDirectorySheet>(null);
  const [workingProjectId, setWorkingProjectId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  /** Opens a sheet that changes something, or says why it cannot be done now. */
  const openSheet = (next: ProjectDirectorySheet): void => {
    if (next && next.kind !== 'menu' && blockedReason) { setSheet(null); toast.error(blockedReason); return; }
    if (!sheet || !next) { setSheet(next); return; }
    setSheet(null);
    afterModalClose(() => setSheet(next));
  };

  const respond = async (project: ProjectRecord, action: 'accept' | 'decline'): Promise<void> => {
    if (blockedReason || workingProjectId) return;
    setWorkingProjectId(project.id);
    try {
      await projectService.respondToInvite(project.id, action);
      toast.success(action === 'accept' ? `You joined ${project.name}` : 'Invitation declined');
      await refresh();
      void projectMyWorkService.refresh();
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'The invitation could not be answered.');
    } finally {
      setWorkingProjectId(null);
    }
  };

  const create = async (values: ProjectCreateValues, onProgress: (label: string) => void): Promise<void> => {
    if (blockedReason) throw new Error(blockedReason);
    const result = await projectTemplateService.createFromTemplate({ ...values, startDate: projectInsightRules.today() }, (stage, done, total) => {
      onProgress(stage === 'project' ? 'Creating the project…' : `Adding the starter plan (${done} of ${total})…`);
    });
    let notInvited = 0;
    if (values.people.length > 0) {
      onProgress('Inviting people…');
      // The project exists by now, so a failed invitation must not look like a failed project.
      notInvited = await projectWorkService.invite(result.projectId, values.people, 'member').then((outcomes) => outcomes.filter((outcome) => outcome.status === 'failed').length, (error: unknown) => {
        console.error('[useProjectDirectoryActions.create] Error:', error);
        return values.people.length;
      });
    }
    setSheet(null);
    if (notInvited > 0) toast.error(`Project created. ${notInvited} ${notInvited === 1 ? 'person was' : 'people were'} not invited; try again from People.`);
    else if (result.starter && result.starter.failed > 0) toast.error(`Project created. ${result.starter.created} of ${result.starter.total} starter items were added; add the rest from the project.`);
    else toast.success(values.status === 'draft' ? 'Draft saved. Start the project when you are ready.' : 'Project created');
    void refresh();
    onCreated(result.projectId, result.template.suggestInvite && values.people.length === 0);
  };

  const saveDetails = async (project: ProjectRecord, values: ProjectFormValues): Promise<void> => {
    await projectService.updateProjectSettings(project.id, values);
    setSheet(null);
    toast.success('Project updated');
    await refresh();
  };

  /** Checked against the status this list shows; the sheet shows any error. */
  const changeStatus = async (project: ProjectRecord, toStatus: ProjectStatus, reason: string, outcome?: ProjectOutcomeInput): Promise<void> => {
    setWorkingProjectId(project.id);
    try {
      await projectService.transitionProject(project.id, { expectedStatus: project.status, toStatus, reason, ...(outcome ? { outcome } : {}) });
      await refresh();
    } finally {
      setWorkingProjectId(null);
    }
  };

  const remove = async (project: ProjectRecord): Promise<void> => {
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      await projectService.deleteProject(project.id);
      toast.success('Project deleted');
      await refresh();
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'The project could not be deleted.');
    } finally {
      setIsDeleting(false);
      setSheet(null);
    }
  };

  return { sheet, openSheet, workingProjectId, isDeleting, respond, create, saveDetails, changeStatus, remove, refresh };
}

export type ProjectDirectoryActions = ReturnType<typeof useProjectDirectoryActions>;
