import { useState } from 'react';
import { Text, View } from 'react-native';
import { AlertTriangle, ChevronRight, CircleDot, ListChecks, Users } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { projectLifecycleRules } from '@/lib/services/ProjectLifecycleRules';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import CustomModal from '@/components/ui/CustomModal';
import { PROJECT_CARD, ProjectButton, ProjectSheetRow } from '@/components/projectManagement/ProjectUiParts';
import ProjectModulesSection from '@/components/projectManagement/ProjectModulesSection';
import ProjectAutomationsPanel from '@/components/projectManagement/ProjectAutomationsPanel';
import ProjectContextSection from '@/components/projectManagement/ProjectContextSection';
import StatusEditorSheet from '@/components/projectManagement/work/statuses/StatusEditorSheet';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectPermissions } from '@/lib/services/ProjectPermissionMatrix';
import type { ProjectRecord } from '@/lib/types/project';

type ProjectSettingsExtrasProps = {
  project: ProjectRecord;
  onDelete: () => Promise<void>;
  /** Called after modules, links or task statuses change, so the screen reloads the project. */
  onModulesChanged: () => void;
  onChangeStatus: () => void;
  onOpenPeople: () => void;
};

/** Under the project details form: status, people, task statuses, who it is for, its parts, and deleting it. */
export default function ProjectSettingsExtras({ project, onDelete, onModulesChanged, onChangeStatus, onOpenPeople }: ProjectSettingsExtrasProps) {
  const { colors } = useAppTheme();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [isEditingStatuses, setIsEditingStatuses] = useState(false);
  // Settings (status, modules, who the project is for) stay with the owner and admins (project.edit).
  const canManage = projectPermissions.can(project.role, 'project.edit');
  // The project's own task statuses: project managers may change them too, like on the server.
  const canEditStatuses = projectPermissions.leads(project.role) && project.status === 'active';
  const isOwner = projectPermissions.can(project.role, 'project.delete');

  const handleDelete = async (): Promise<void> => {
    if (deleting) return;
    setDeleting(true);
    try { await onDelete(); toast.success('Project deleted'); }
    catch (error: unknown) { toast.error(error instanceof Error ? error.message : 'The project could not be deleted.'); }
    finally { setDeleting(false); setConfirmOpen(false); }
  };

  const card = { ...PROJECT_CARD, borderColor: colors.border, backgroundColor: colors.surface } as const;
  const chevron = <ChevronRight size={20} color={colors.icon} />;

  return (
    <View style={{ gap: 12 }}>
      {canManage || canEditStatuses ? (
        <View style={[card, { paddingHorizontal: 0, paddingVertical: 4, gap: 0, overflow: 'hidden' }]}>
          {canManage ? <ProjectSheetRow label="Project status" detail={projectLifecycleRules.label(project.status)} icon={<CircleDot size={20} color={colors.icon} />} right={chevron} onPress={onChangeStatus} /> : null}
          {canManage ? <ProjectSheetRow label="People" detail="Invite people and change roles" icon={<Users size={20} color={colors.icon} />} right={chevron} onPress={onOpenPeople} /> : null}
          {canEditStatuses ? <ProjectSheetRow label="Task statuses" detail={projectInsightRules.workflowOf(project).map((status) => status.name).join(', ')} icon={<ListChecks size={20} color={colors.icon} />} right={chevron} onPress={() => setIsEditingStatuses(true)} /> : null}
        </View>
      ) : null}

      {canManage ? <ProjectContextSection project={project} onChanged={onModulesChanged} /> : null}

      <ProjectModulesSection projectId={project.id} modules={project.modules} canManage={canManage} onChanged={onModulesChanged} />

      {/* Server-run automations; hidden while EPROJECTS_AUTOMATIONS is off. */}
      <ProjectAutomationsPanel projectId={project.id} />

      {isOwner ? (
        <View style={[card, { borderColor: colors.destructiveText }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><AlertTriangle size={16} color={colors.destructive} /><Text style={{ color: colors.destructiveText, fontSize: 15, fontWeight: '800' }}>Delete project</Text></View>
          <Text style={{ color: colors.mutedText, fontSize: 13, lineHeight: 18 }}>Removes the project and its tasks for everyone. To keep a record instead, archive it.</Text>
          <ProjectButton label="Delete project" variant="danger" isBusy={deleting} onPress={() => setConfirmOpen(true)} />
        </View>
      ) : null}

      <StatusEditorSheet visible={isEditingStatuses} project={project} onSaved={onModulesChanged} onClose={() => setIsEditingStatuses(false)} />

      <CustomModal
        visible={confirmOpen}
        type="danger"
        title="Delete project?"
        message={`${project.name} and all of its tasks will be removed for every member.`}
        confirmText="Delete"
        cancelText="Keep"
        isLoading={deleting}
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmOpen(false)}
        onClose={() => setConfirmOpen(false)}
      />
    </View>
  );
}
