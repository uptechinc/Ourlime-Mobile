import { Archive, ArchiveRestore, Pencil, Trash2 } from 'lucide-react-native';
import { toast } from 'sonner-native';
import ProjectActionSheet from '@/components/projectManagement/ProjectActionSheet';
import ProjectCreateSheet from '@/components/projectManagement/ProjectCreateSheet';
import ProjectFormSheet from '@/components/projectManagement/ProjectFormSheet';
import ProjectLifecycleSheet from '@/components/projectManagement/ProjectLifecycleSheet';
import { ProjectSheetRow } from '@/components/projectManagement/ProjectUiParts';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ProjectDirectoryActions } from '@/lib/hooks/useProjectDirectoryActions';

type ProjectDirectorySheetsProps = { actions: ProjectDirectoryActions };

/** The sheets behind the Projects tab: create, the ⋯ menu, edit, status, delete and declining an invitation. */
export default function ProjectDirectorySheets({ actions }: ProjectDirectorySheetsProps) {
  const { colors } = useAppTheme();
  const { sheet, openSheet } = actions;
  const project = sheet && sheet.kind !== 'create' ? sheet.project : null;
  const isClosed = project?.status === 'archived' || project?.status === 'cancelled';
  const close = (): void => openSheet(null);
  const isOpen = (kind: 'menu' | 'edit' | 'status' | 'delete' | 'decline'): boolean => sheet?.kind === kind;

  return (
    <>
      <ProjectActionSheet visible={isOpen('menu')} title={project?.name ?? ''} onClose={close}>
        {project ? <>
          <ProjectSheetRow label="Edit details" detail="Name, purpose, colour, target date and tags" icon={<Pencil size={18} color={colors.icon} />} onPress={() => openSheet({ kind: 'edit', project })} />
          <ProjectSheetRow
            label={project.status === 'archived' ? 'Restore project' : project.status === 'cancelled' ? 'Reopen project' : 'Change status'}
            detail="Pause, complete, archive or restore, with a note for the team"
            icon={isClosed ? <ArchiveRestore size={18} color={colors.icon} /> : <Archive size={18} color={colors.icon} />}
            onPress={() => openSheet({ kind: 'status', project })}
          />
          {project.isOwner ? <ProjectSheetRow label="Delete project" tone="danger" icon={<Trash2 size={18} color={colors.destructive} />} onPress={() => openSheet({ kind: 'delete', project })} /> : null}
        </> : null}
      </ProjectActionSheet>
      <ProjectCreateSheet visible={sheet?.kind === 'create'} onClose={close} onSubmit={actions.create} />
      <ProjectFormSheet visible={isOpen('edit')} project={isOpen('edit') ? project : null} title="Edit project" onClose={close} onSubmit={async (values) => { if (project) await actions.saveDetails(project, values); }} />
      <ProjectLifecycleSheet
        visible={isOpen('status')}
        projectName={project?.name ?? ''}
        status={project?.status ?? 'active'}
        initialTarget={isClosed ? 'active' : null}
        onClose={close}
        onConfirm={async (toStatus, reason, outcome) => { if (project) await actions.changeStatus(project, toStatus, reason, outcome); }}
        onStale={() => { close(); toast.error('This project changed since the list loaded. The list was refreshed.'); void actions.refresh(); }}
      />
      <CustomModal
        visible={isOpen('decline')}
        type="warning"
        title="Decline invitation?"
        message={`This removes the invitation to ${project?.name ?? 'this project'}. The project owner can invite you again later.`}
        confirmText="Decline"
        cancelText="Cancel"
        onConfirm={() => { close(); if (project) void actions.respond(project, 'decline'); }}
        onCancel={close}
        onClose={close}
      />
      <CustomModal
        visible={isOpen('delete')}
        type="danger"
        title="Delete project?"
        message={`${project?.name ?? 'This project'} and all of its tasks will be removed for every member. To keep a record instead, archive it.`}
        confirmText="Delete project"
        cancelText="Cancel"
        isLoading={actions.isDeleting}
        onConfirm={() => { if (project) void actions.remove(project); }}
        onCancel={close}
        onClose={close}
      />
    </>
  );
}
