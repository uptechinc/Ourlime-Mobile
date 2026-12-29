import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ArrowDown, ArrowUp, Plus } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { PROJECT_RIPPLE, ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import StatusMark from '@/components/projectManagement/work/pickers/StatusMark';
import StatusSheet from '@/components/projectManagement/work/pickers/StatusSheet';
import StatusEditSheet from '@/components/projectManagement/work/statuses/StatusEditSheet';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectWorkflowEditRules, STATUS_KINDS } from '@/lib/services/ProjectWorkflowEditRules';
import { projectWorkErrorMessage, projectWorkService } from '@/lib/services/ProjectWorkService';
import type { ProjectRecord, WorkflowStatus } from '@/lib/types/project';
import { WORKFLOW_LIMIT } from '@/lib/types/projectWork';

type StatusEditorSheetProps = { visible: boolean; project: Pick<ProjectRecord, 'id' | 'workflow'>; onSaved: () => void; onClose: () => void };

/** Mounted only while open, so it starts from the project's current statuses. */
export default function StatusEditorSheet(props: StatusEditorSheetProps) {
  return props.visible ? <StatusEditorContent {...props} /> : null;
}

/** The project's own statuses: add, rename, recolour, reorder and remove. Nothing changes until Save. */
function StatusEditorContent({ project, onSaved, onClose }: StatusEditorSheetProps) {
  const { colors } = useAppTheme();
  // What the editor opened with, so a reload behind it does not change the comparison.
  const [saved] = useState(() => projectInsightRules.workflowOf(project));
  const [draft, setDraft] = useState(() => projectWorkflowEditRules.start(saved));
  const [editing, setEditing] = useState<WorkflowStatus | null>(null);
  const [removing, setRemoving] = useState<WorkflowStatus | null>(null);
  const [isLeaving, setIsLeaving] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const hasChanged = useMemo(() => projectWorkflowEditRules.hasChanged(draft, saved), [draft, saved]);
  const last = draft.workflow.length - 1;

  const handleClose = (): void => {
    if (isSaving) return;
    if (hasChanged) setIsLeaving(true); else onClose();
  };
  const handleSave = async (): Promise<void> => {
    if (isSaving) return;
    if (!hasChanged) { onClose(); return; }
    setIsSaving(true);
    setError('');
    try {
      const { moved } = await projectWorkService.updateWorkflow(project.id, draft.workflow, draft.moves);
      toast.success(moved > 0 ? `Statuses saved. ${moved} ${moved === 1 ? 'task' : 'tasks'} moved.` : 'Statuses saved');
      onSaved();
      onClose();
    } catch (cause: unknown) {
      setError(projectWorkErrorMessage(cause, 'The statuses were not saved. Try again.'));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <PickerSheet visible title="Task statuses" actionLabel={isSaving ? 'Saving…' : hasChanged ? 'Save' : 'Done'} isActionDisabled={isSaving} onAction={() => void handleSave()} onClose={handleClose} isLocked={isSaving || hasChanged}>
      {error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructiveText }]}>{error}</Text> : null}
      <ScrollView pointerEvents={isSaving ? 'none' : 'auto'} style={{ opacity: isSaving ? 0.5 : 1 }}>
        {draft.workflow.map((status, index) => {
          const kind = STATUS_KINDS.find((entry) => entry.value === status.category)?.label ?? '';
          const isPlain = kind.toLowerCase() === status.name.toLowerCase();
          return (
            <View key={status.id} style={styles.row}>
              <Pressable accessibilityRole="button" accessibilityLabel={isPlain ? status.name : `${status.name}, ${kind}`} accessibilityHint="Edits this status" onPress={() => setEditing(status)} android_ripple={PROJECT_RIPPLE} style={styles.status}>
                <StatusMark status={status} />
                <View style={styles.copy}>
                  <Text numberOfLines={1} style={{ color: colors.text, fontSize: 16, fontWeight: '500' }}>{status.name}</Text>
                  {isPlain ? null : <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 13 }}>{kind}</Text>}
                </View>
              </Pressable>
              <ProjectIconButton size={44} accessibilityLabel={`Move ${status.name} up`} isDisabled={index === 0} onPress={() => setDraft((current) => projectWorkflowEditRules.shift(current, status.id, -1))}><ArrowUp size={18} color={colors.icon} /></ProjectIconButton>
              <ProjectIconButton size={44} accessibilityLabel={`Move ${status.name} down`} isDisabled={index === last} onPress={() => setDraft((current) => projectWorkflowEditRules.shift(current, status.id, 1))}><ArrowDown size={18} color={colors.icon} /></ProjectIconButton>
            </View>
          );
        })}
        {projectWorkflowEditRules.canAdd(draft.workflow)
          ? <PickerRow role="button" label="Add status" leading={<Plus size={20} color={colors.accentText} />} onPress={() => setEditing(projectWorkflowEditRules.newStatus(draft.workflow, `s-${Date.now().toString(36)}`))} />
          : <Text style={[styles.error, { color: colors.mutedText }]}>A project can have up to {WORKFLOW_LIMIT} statuses.</Text>}
      </ScrollView>

      {editing ? (
        <StatusEditSheet
          key={editing.id}
          status={editing}
          workflow={draft.workflow}
          onSave={(status) => { setDraft((current) => projectWorkflowEditRules.save(current, status)); setEditing(null); }}
          onRemove={() => { setRemoving(editing); setEditing(null); }}
          onClose={() => setEditing(null)}
        />
      ) : null}
      <StatusSheet
        visible={removing !== null}
        title={`Move "${removing?.name ?? ''}" tasks to`}
        workflow={draft.workflow.filter((status) => status.id !== removing?.id)}
        selectedId=""
        onSelect={(target) => { if (removing) setDraft((current) => projectWorkflowEditRules.remove(current, removing.id, target.id, saved)); }}
        onClose={() => setRemoving(null)}
      />
      <CustomModal visible={isLeaving} type="warning" title="Discard your changes?" message="The statuses stay as they were." confirmText="Discard" cancelText="Keep editing" onConfirm={onClose} onCancel={() => setIsLeaving(false)} onClose={() => setIsLeaving(false)} />
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  error: { paddingHorizontal: 16, paddingVertical: 8, fontSize: 14, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
  status: { flex: 1, minWidth: 0, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  copy: { flex: 1, minWidth: 0, gap: 4 },
});
