import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Paperclip, Trash2 } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { FileTypeIcon } from '@/components/projectManagement/ProjectFilesPanel';
import { PROJECT_GUTTER, PROJECT_RIPPLE, ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import { formatFileSize } from '@/components/projectManagement/projectFormat';
import { projectFileKey, useProjectFileOpener } from '@/components/projectManagement/useProjectFileOpener';
import { TaskSection } from '@/components/projectManagement/work/task/TaskParts';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectService } from '@/lib/services/ProjectService';
import { projectWorkErrorMessage } from '@/lib/services/ProjectWorkService';
import type { FileAttachment, Task, TeamMember } from '@/lib/types/project';

type TaskFilesProps = { projectId: string; task: Task; memberById: ReadonlyMap<string, TeamMember>; canWrite: boolean };
const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** The task's files: open, add and delete. */
export default function TaskFiles({ projectId, task, memberById, canWrite }: TaskFilesProps) {
  const { colors } = useAppTheme();
  const { openingKey, openFile } = useProjectFileOpener(projectId);
  const [busyId, setBusyId] = useState('');
  const [deleting, setDeleting] = useState<FileAttachment | null>(null);

  const run = async (id: string, action: () => Promise<unknown>): Promise<void> => {
    if (busyId) return;
    setBusyId(id);
    try {
      await action();
    } catch (error: unknown) {
      toast.error(projectWorkErrorMessage(error, 'The file could not be saved. Try again.'));
    } finally {
      setBusyId('');
    }
  };
  const handleAdd = async (): Promise<void> => {
    const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
    const asset = result.canceled ? undefined : result.assets[0];
    if (!asset) return;
    const size = asset.size ?? 0;
    if (!size || size > MAX_ATTACHMENT_BYTES) { toast.error('Choose a file that is not empty and is 10 MB or smaller.'); return; }
    await run('add', () => projectService.addAttachment(projectId, task.id, { uri: asset.uri, name: asset.name, size, mimeType: asset.mimeType ?? 'application/octet-stream' }));
  };
  const handleDelete = (): void => {
    const file = deleting;
    setDeleting(null);
    if (file) void run(file.id, () => projectService.deleteAttachment(projectId, task.id, file.id));
  };

  if (!canWrite && task.attachments.length === 0) return null;
  return (
    <TaskSection title="Files" detail={task.attachments.length > 0 ? String(task.attachments.length) : undefined}>
      {task.attachments.map((file) => {
        const target = { kind: 'task', taskId: task.id, attachmentId: file.id } as const;
        const isWaiting = openingKey === projectFileKey(target) || busyId === file.id;
        return (
          <View key={file.id} style={styles.file}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Open ${file.name}`} accessibilityState={{ busy: isWaiting }} disabled={isWaiting} onPress={() => void openFile(target)} android_ripple={PROJECT_RIPPLE} style={styles.open}>
              <View style={styles.icon}>{isWaiting ? <ActivityIndicator size="small" color={colors.accent} /> : <FileTypeIcon type={file.type || ''} />}</View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: colors.text, fontSize: 15, fontWeight: '600' }}>{file.name}</Text>
                <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 13 }}>{[formatFileSize(file.size), memberById.get(file.uploadedBy)?.name].filter(Boolean).join(', ')}</Text>
              </View>
            </Pressable>
            {canWrite ? <ProjectIconButton size={44} accessibilityLabel={`Delete ${file.name}`} isDisabled={Boolean(busyId)} onPress={() => setDeleting(file)}><Trash2 size={18} color={colors.icon} /></ProjectIconButton> : null}
          </View>
        );
      })}
      {canWrite ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Add a file, up to 10 MB" accessibilityState={{ busy: busyId === 'add' }} disabled={Boolean(busyId)} onPress={() => void handleAdd()} android_ripple={PROJECT_RIPPLE} style={styles.open}>
          <View style={styles.icon}>{busyId === 'add' ? <ActivityIndicator size="small" color={colors.accent} /> : <Paperclip size={20} color={colors.mutedText} />}</View>
          <Text style={{ color: colors.mutedText, fontSize: 15 }}>{busyId === 'add' ? 'Uploading…' : 'Add a file'}</Text>
        </Pressable>
      ) : null}
      <CustomModal visible={deleting !== null} type="danger" title="Delete this file?" message={`"${deleting?.name ?? ''}" will be removed from the task for everyone.`} confirmText="Delete" cancelText="Cancel" onConfirm={handleDelete} onClose={() => setDeleting(null)} />
    </TaskSection>
  );
}

const styles = StyleSheet.create({
  file: { flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
  open: { flex: 1, minWidth: 0, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: PROJECT_GUTTER },
  icon: { width: 24, alignItems: 'center' },
});
