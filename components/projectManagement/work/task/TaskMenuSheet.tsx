import { useState } from 'react';
import { Share } from 'react-native';
import { Archive, Copy, Share2, Trash2 } from 'lucide-react-native';
import { toast } from 'sonner-native';
import ProjectActionSheet from '@/components/projectManagement/ProjectActionSheet';
import { ProjectSheetRow } from '@/components/projectManagement/ProjectUiParts';
import CustomModal from '@/components/ui/CustomModal';
import { showUndoToast } from '@/components/ui/UndoToast';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ProjectTaskActions } from '@/lib/hooks/useProjectTaskActions';
import { deepLinkService } from '@/lib/services/DeepLinkService';
import { projectService } from '@/lib/services/ProjectService';
import { projectWorkErrorMessage } from '@/lib/services/ProjectWorkService';
import type { ProjectRecord, Task, TeamMember } from '@/lib/types/project';
import { afterModalClose } from '@/lib/utils/afterModalClose';

type TaskMenuSheetProps = {
  visible: boolean;
  task: Task;
  project: ProjectRecord;
  members: TeamMember[];
  canDuplicate: boolean;
  canArchive: boolean;
  actions: ProjectTaskActions;
  onClose: () => void;
  /** The task left the project's list; close its screen. */
  onRemoved: () => void;
};

/** Share, duplicate, archive and delete. */
export default function TaskMenuSheet({ visible, task, project, members, canDuplicate, canArchive, actions, onClose, onRemoved }: TaskMenuSheetProps) {
  const { colors } = useAppTheme();
  const [isConfirming, setIsConfirming] = useState(false);
  const handleDuplicate = async (): Promise<void> => {
    onClose();
    try {
      await projectService.duplicateTask(project, members, task);
      toast.success('Task duplicated');
    } catch (error: unknown) {
      toast.error(projectWorkErrorMessage(error, 'The task was not duplicated. Try again.'));
    }
  };
  const handleRemove = async (kind: 'archive' | 'remove'): Promise<void> => {
    setIsConfirming(false);
    onClose();
    // The task leaves the lists at once, so the screen closes first; a failure puts it back and says why.
    onRemoved();
    if (kind === 'remove') { if (await actions.remove(task)) toast.success('Task deleted'); return; }
    const archived = await actions.archive(task);
    if (archived) showUndoToast('Task archived', () => void actions.bulkRestore(archived));
  };
  const handleShare = (): void => {
    onClose();
    afterModalClose(() => {
      Share.share({ message: `${task.title}\n${deepLinkService.getProjectTaskShareUrl(project.id, task.id)}` })
        .catch((error: unknown) => console.warn('[TaskMenuSheet.handleShare] Error:', error instanceof Error ? error.message : 'not shared'));
    });
  };
  return (
    <>
      <ProjectActionSheet visible={visible} title={task.title} onClose={onClose}>
        {task.archived ? null : <ProjectSheetRow label="Share link" detail="Opens for people in this project" icon={<Share2 size={18} color={colors.icon} />} onPress={handleShare} />}
        {canDuplicate ? <ProjectSheetRow label="Duplicate" icon={<Copy size={18} color={colors.icon} />} onPress={() => void handleDuplicate()} /> : null}
        {canArchive ? <ProjectSheetRow label="Archive" icon={<Archive size={18} color={colors.icon} />} onPress={() => void handleRemove('archive')} /> : null}
        {canArchive ? <ProjectSheetRow label="Delete" tone="danger" icon={<Trash2 size={18} color={colors.destructiveText} />} onPress={() => { onClose(); afterModalClose(() => setIsConfirming(true)); }} /> : null}
      </ProjectActionSheet>
      <CustomModal visible={isConfirming} type="danger" title="Delete this task?" message={`"${task.title}" will be deleted for everyone. This cannot be undone.`} confirmText="Delete" cancelText="Cancel" onConfirm={() => void handleRemove('remove')} onClose={() => setIsConfirming(false)} />
    </>
  );
}
