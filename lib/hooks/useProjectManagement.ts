import { useState } from 'react';
import { useRouter } from 'expo-router';
import { toast } from 'sonner-native';
import type { ProjectFormValues } from '@/components/projectManagement/ProjectFormSheet';
import { projectEntitlementService } from '@/lib/services/ProjectEntitlementService';
import { projectExportService } from '@/lib/services/ProjectExportService';
import { projectService } from '@/lib/services/ProjectService';
import type { Milestone, ProjectOutcomeInput, ProjectRecord, ProjectStatus, Task, TeamMember } from '@/lib/types/project';

type ProjectManagementInput = {
  project: ProjectRecord;
  tasks: Task[];
  milestones: Milestone[];
  teamMembers: TeamMember[];
  currentUserId: string;
  /** Everything arrived from the server, so an export is complete. */
  isSynced: boolean;
  onPatchProject: (updates: Partial<ProjectRecord>) => void;
  onReload: () => Promise<void>;
};

const messageOf = (error: unknown, fallback: string): string => (error instanceof Error ? error.message : fallback);

/** Changes to the project itself: details, status, plan, invitations, leaving and exports. */
export function useProjectManagement({ project, tasks, milestones, teamMembers, currentUserId, isSynced, onPatchProject, onReload }: ProjectManagementInput) {
  const router = useRouter();
  const [isLeaving, setIsLeaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  return {
    isLeaving,
    saveDetails: async (values: ProjectFormValues): Promise<void> => {
      await projectService.updateProjectSettings(project.id, values);
      toast.success('Project updated');
      void onReload();
    },
    /** Checked against the status this screen shows. Throws, so the sheet can stay open with the reason. */
    changeStatus: async (toStatus: ProjectStatus, reason: string, outcome?: ProjectOutcomeInput): Promise<void> => {
      await projectService.transitionProject(project.id, { expectedStatus: project.status, toStatus, reason, ...(outcome ? { outcome } : {}) });
      onPatchProject({ status: toStatus, statusChangedAt: new Date(), statusChangedBy: currentUserId });
      void onReload();
    },
    deleteProject: async (): Promise<void> => {
      await projectService.deleteProject(project.id);
      router.replace('/projectManagement');
    },
    leaveProject: async (): Promise<void> => {
      if (isLeaving) return;
      setIsLeaving(true);
      try {
        await projectService.leaveProject(project.id);
        router.replace('/projectManagement');
      } catch (error: unknown) {
        toast.error(messageOf(error, 'You could not leave the project. Try again.'));
      } finally {
        setIsLeaving(false);
      }
    },
    toggleAutoAssign: async (): Promise<void> => {
      const isOn = !projectEntitlementService.isAutomationRuleEnabled(project, '1');
      try {
        await projectService.updateProjectPlan(project.id, { automationRules: { ...project.automationRules, '1': isOn } });
        toast.success(isOn ? 'New unassigned tasks go to the owner' : 'New tasks stay unassigned unless someone is picked');
      } catch (error: unknown) {
        toast.error(messageOf(error, 'The setting could not be saved.'));
      }
    },
    exportProject: async (kind: 'csv' | 'summary'): Promise<void> => {
      if (isExporting) return;
      if (!isSynced) { toast.info('The project is still loading. Try the export again in a moment.'); return; }
      setIsExporting(true);
      const progress = toast.loading('Preparing the export');
      try {
        if (kind === 'csv') await projectExportService.exportTasksToCsv(project, tasks, teamMembers);
        else await projectExportService.exportProjectSummary(project, tasks, teamMembers, milestones);
        toast.dismiss(progress);
      } catch (error: unknown) {
        toast.dismiss(progress);
        toast.error(messageOf(error, 'The export could not be made. Try again.'));
      } finally {
        setIsExporting(false);
      }
    },
  };
}

export type ProjectManagement = ReturnType<typeof useProjectManagement>;
