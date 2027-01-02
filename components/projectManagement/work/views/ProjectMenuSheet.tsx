import { Archive, Globe2, LogOut, Pencil, Sparkles } from 'lucide-react-native';
import ProjectActionSheet from '@/components/projectManagement/ProjectActionSheet';
import { ProjectSheetRow } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectEntitlementService } from '@/lib/services/ProjectEntitlementService';
import type { ProjectRecord } from '@/lib/types/project';
import { afterModalClose } from '@/lib/utils/afterModalClose';

type ProjectMenuSheetProps = {
  visible: boolean;
  project: ProjectRecord;
  canManage: boolean;
  onClose: () => void;
  onChangeStatus: () => void;
  onEditDetails: () => void;
  onOpenPublicPage: () => void;
  onUpgrade: () => void;
  onLeave: () => void;
};

/** What can be done with the project itself. Its views are in the view bar. */
export default function ProjectMenuSheet({ visible, project, canManage, onClose, onChangeStatus, onEditDetails, onOpenPublicPage, onUpgrade, onLeave }: ProjectMenuSheetProps) {
  const { colors } = useAppTheme();
  const icon = { size: 18, color: colors.icon };
  const closeThen = (action: () => void) => (): void => { onClose(); afterModalClose(action); };
  return (
    <ProjectActionSheet visible={visible} title={project.name} onClose={onClose}>
      <ProjectSheetRow label={canManage ? 'Edit details' : 'Project details'} detail="Name, purpose, colour, target date and tags" icon={<Pencil {...icon} />} onPress={closeThen(onEditDetails)} />
      {canManage ? <ProjectSheetRow label="Project status" detail="Pause, complete, archive or restore" icon={<Archive {...icon} />} onPress={closeThen(onChangeStatus)} /> : null}
      {project.context === 'public' ? <ProjectSheetRow label="Public page" detail="What anyone with the link sees" icon={<Globe2 {...icon} />} onPress={closeThen(onOpenPublicPage)} /> : null}
      {canManage && !projectEntitlementService.isPremium(project) ? <ProjectSheetRow label="Premium plan" detail="Plan options for this project" icon={<Sparkles {...icon} />} onPress={closeThen(onUpgrade)} /> : null}
      {project.isOwner ? null : <ProjectSheetRow label="Leave project" tone="danger" icon={<LogOut size={18} color={colors.destructiveText} />} onPress={closeThen(onLeave)} />}
    </ProjectActionSheet>
  );
}
