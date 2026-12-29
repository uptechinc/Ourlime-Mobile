import { useState } from 'react';
import { Archive, Copy, Trash2 } from 'lucide-react-native';
import { toast } from 'sonner-native';
import ProjectActionSheet from '@/components/projectManagement/ProjectActionSheet';
import { ProjectSheetRow } from '@/components/projectManagement/ProjectUiParts';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ProjectTaskActions } from '@/lib/hooks/useProjectTaskActions';
import { projectService } from '@/lib/services/ProjectService';
import { projectWorkErrorMessage } from '@/lib/services/ProjectWorkService';
import type { ProjectRecord, Task, TeamMember } from '@/lib/types/project';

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

/** Duplicate, archive and delete. */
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
    if (await actions[kind](task)) toast.success(kind === 'archive' ? 'Task archived' : 'Task deleted');
  };
  return (
    <>
      <ProjectActionSheet visible={visible} title={task.title} onClose={onClose}>
        {canDuplicate ? <ProjectSheetRow label="Duplicate" icon={<Copy size={18} color={colors.icon} />} onPress={() => void handleDuplicate()} /> : null}
        {canArchive ? <ProjectSheetRow label="Archive" icon={<Archive size={18} color={colors.icon} />} onPress={() => void handleRemove('archive')} /> : null}
        {canArchive ? <ProjectSheetRow label="Delete" tone="danger" icon={<Trash2 size={18} color={colors.destructiveText} />} onPress={() => { onClose(); setIsConfirming(true); }} /> : null}
      </ProjectActionSheet>
      <CustomModal visible={isConfirming} type="danger" title="Delete this task?" message={`"${task.title}" will be deleted for everyone. This cannot be undone.`} confirmText="Delete" cancelText="Cancel" onConfirm={() => void handleRemove('remove')} onClose={() => setIsConfirming(false)} />
    </>
  );
}
