import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Modal from '@/components/ui/SafeAreaModal';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { CheckCircle2, ChevronRight, Milestone as MilestoneIcon, MoreHorizontal, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import DateTimeField from '@/components/ui/DateTimeField';
import AppToastHost from '@/components/ui/AppToastHost';
import CustomModal from '@/components/ui/CustomModal';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import ProjectColorPicker from '@/components/projectManagement/ProjectColorPicker';
import { DEFAULT_PROJECT_COLOR, projectColorHex } from '@/components/projectManagement/projectColors';
import ProjectActionSheet from '@/components/projectManagement/ProjectActionSheet';
import { toCalendarString } from '@/components/projectManagement/projectFormat';
import PeopleSheet from '@/components/projectManagement/work/pickers/PeopleSheet';
import { peopleOfTeam } from '@/components/projectManagement/work/pickers/pickerPeople';
import {
  PROJECT_GUTTER, PROJECT_RIPPLE, ProjectButton, ProjectEmptyState, ProjectIconButton, ProjectPill, ProjectProgressBar, ProjectScreenHeader, ProjectSheetRow, type ProjectTone,
} from '@/components/projectManagement/ProjectUiParts';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectService } from '@/lib/services/ProjectService';
import { projectPermissions } from '@/lib/services/ProjectPermissionMatrix';
import type { ProjectTaskFilter } from '@/lib/services/ProjectTaskFilterRules';
import { parseDateKey } from '@/lib/services/ProjectDateRules';
import { statusOfTask } from '@/lib/types/projectWork';
import type { Milestone, MilestoneFieldUpdate, ProjectRecord, Task, TeamMember } from '@/lib/types/project';
import ReadableColumn from '@/components/ui/ReadableColumn';
import { afterModalClose } from '@/lib/utils/afterModalClose';

type ProjectMilestonesPanelProps = {
  project: ProjectRecord;
  milestones: Milestone[];
  tasks: Task[];
  /** People who joined; a milestone's owner is one of them. */
  members: TeamMember[];
  /** Members who can change project content (not viewers, not read-only projects). */
  canEdit: boolean;
  currentUserId: string;
  /** Opens the add form from outside (the Overview's "Set a milestone"). */
  isCreateOpen: boolean;
  onOpenCreate: () => void;
  onCloseCreate: () => void;
  onOpenTask: (task: Task) => void;
  onAddTask: (milestoneId: string) => void;
  /** Opens the list on one milestone's tasks. */
  onOpenFiltered: (filter: Partial<ProjectTaskFilter>) => void;
};

const MAX_LINKED_SHOWN = 4;
const DESCRIPTION_LIMIT = 1000;

/** Milestones in date order with the progress of their linked tasks, plus the form that adds or changes one. */
export default function ProjectMilestonesPanel({ project, milestones, tasks, members, canEdit, currentUserId, isCreateOpen, onOpenCreate, onCloseCreate, onOpenTask, onAddTask, onOpenFiltered }: ProjectMilestonesPanelProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [dueDate, setDueDate] = useState<Date | null>(null);
  const [color, setColor] = useState<string>(DEFAULT_PROJECT_COLOR);
  const [description, setDescription] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [isChoosingOwner, setIsChoosingOwner] = useState(false);
  const [editing, setEditing] = useState<Milestone | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Milestone | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [menuTarget, setMenuTarget] = useState<Milestone | null>(null);
  const workflow = projectInsightRules.workflowOf(project);
  const today = projectInsightRules.today();
  const sorted = useMemo(() => projectInsightRules.sortMilestones(milestones), [milestones]);
  const canManage = projectPermissions.can(project.role, 'milestone.manage');

  const people = useMemo(() => peopleOfTeam(members), [members]);
  const ownerNameOf = (userId: string): string => (userId === currentUserId ? 'Me' : members.find((member) => member.id === userId)?.name ?? 'Former member');
  const isFormOpen = isCreateOpen || editing !== null;

  const resetForm = (): void => { setName(''); setDueDate(null); setColor(DEFAULT_PROJECT_COLOR); setDescription(''); setOwnerId(''); };
  const closeForm = (): void => {
    if (saving) return;
    setIsChoosingOwner(false);
    // What was typed for a new milestone is kept until it is added; an edit always starts from the saved values.
    if (editing) { setEditing(null); resetForm(); } else onCloseCreate();
  };
  const handleStartEdit = (milestone: Milestone): void => {
    setName(milestone.name);
    setDescription(milestone.description ?? '');
    setDueDate(parseDateKey((milestone.dueDate || '').slice(0, 10)));
    setColor(milestone.color || DEFAULT_PROJECT_COLOR);
    setOwnerId(milestone.ownerId ?? '');
    setEditing(milestone);
  };

  const handleSave = async (): Promise<void> => {
    if (saving) return;
    if (!name.trim()) { toast.error('Give the milestone a name.'); return; }
    const values = { name: name.trim(), description: description.trim(), dueDate: dueDate ? toCalendarString(dueDate) : '', color, ownerId };
    setSaving(true);
    try {
      if (editing) {
        // Only what changed: an owner who has left the project must not block a new name.
        const changes: MilestoneFieldUpdate = {
          ...(values.name !== editing.name ? { name: values.name } : {}),
          ...(values.description !== (editing.description ?? '') ? { description: values.description } : {}),
          ...(values.dueDate !== (editing.dueDate || '').slice(0, 10) ? { dueDate: values.dueDate } : {}),
          ...(values.color !== (editing.color || DEFAULT_PROJECT_COLOR) ? { color: values.color } : {}),
          ...(values.ownerId !== (editing.ownerId ?? '') ? { ownerId: values.ownerId } : {}),
        };
        if (Object.keys(changes).length > 0) {
          await projectService.updateMilestone(project.id, editing.id, changes);
          toast.success('Milestone saved');
        }
        setEditing(null);
      } else {
        await projectService.createMilestone(project.id, values);
        toast.success('Milestone added');
        onCloseCreate();
      }
      resetForm();
    } catch (error: unknown) {
      console.error('[ProjectMilestonesPanel.handleSave] Error:', error);
      toast.error(error instanceof Error ? error.message : 'The milestone could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (milestone: Milestone): Promise<void> => {
    if (busyId) return;
    setBusyId(milestone.id);
    try {
      await projectService.setMilestoneCompleted(project.id, milestone.id, !milestone.completed);
      toast.success(milestone.completed ? 'Milestone reopened' : 'Milestone completed');
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'The milestone could not be updated.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (): Promise<void> => {
    const target = deleteTarget;
    setDeleteTarget(null);
    if (!target) return;
    try { await projectService.deleteMilestone(project.id, target.id); toast.success('Milestone deleted'); }
    catch (error: unknown) { toast.error(error instanceof Error ? error.message : 'The milestone could not be deleted.'); }
  };

  const statusOf = (milestone: Milestone): { label: string; tone: ProjectTone } => {
    if (milestone.completed) return { label: 'Completed', tone: 'success' };
    const due = projectInsightRules.dueLabel(milestone.dueDate, today);
    if (!due) return { label: 'No date', tone: 'neutral' };
    return { label: due.label, tone: due.tone === 'danger' ? 'danger' : due.tone === 'warning' ? 'warning' : 'neutral' };
  };

  return (
    <View style={{ gap: 12 }}>
      {canEdit && sorted.length > 0 ? <ProjectButton label="Add milestone" icon={<Plus size={18} color="#ffffff" />} onPress={onOpenCreate} /> : null}

      {sorted.length === 0 ? (
        <View style={styles.card}>
          <ProjectEmptyState
            icon={<MilestoneIcon size={34} color={colors.accentText} />}
            title="No milestones yet"
            hint={'A milestone is a checkpoint with a date, like "Venue booked" or "First release". Link tasks to it to see how close you are.'}
            actionLabel={canEdit ? 'Add the first milestone' : undefined}
            onAction={canEdit ? onOpenCreate : undefined}
          />
        </View>
      ) : sorted.map((milestone) => {
        const all = projectInsightRules.sortTasks(tasks.filter((task) => task.milestoneId === milestone.id));
        const linked = [...all.filter((task) => projectInsightRules.isOpen(task)), ...all.filter((task) => !projectInsightRules.isOpen(task))];
        const day = milestone.dueDate ? projectInsightRules.shortDate(milestone.dueDate, today) : '';
        const progress = projectInsightRules.milestoneProgress(milestone.id, tasks);
        const status = statusOf(milestone);
        // Changing, completing, reopening and deleting: the person who added the milestone or a manager (the server enforces it).
        const canChange = canEdit && (canManage || (Boolean(currentUserId) && milestone.createdBy === currentUserId));
        return (
          <View key={milestone.id} style={[styles.card, milestone.completed && { opacity: 0.85 }]}>
            <View style={styles.titleRow}>
              <View style={[styles.dot, { backgroundColor: projectColorHex(milestone.color) }]} />
              <View style={{ flex: 1, minWidth: 0, gap: 8 }}>
                <Text numberOfLines={3} style={[styles.name, milestone.completed && styles.nameDone]}>{milestone.name}</Text>
                <View style={styles.pills}>
                  <ProjectPill label={status.label} tone={status.tone} />
                  {day && !milestone.completed && !status.label.includes(day) ? <Text style={styles.muted}>{day}</Text> : null}
                </View>
              </View>
              {canChange ? (
                <ProjectIconButton size={44} accessibilityLabel={`Options for ${milestone.name}`} isDisabled={busyId === milestone.id} onPress={() => setMenuTarget(milestone)}>
                  <MoreHorizontal size={20} color={colors.icon} />
                </ProjectIconButton>
              ) : null}
            </View>
            {milestone.description ? <Text style={styles.muted}>{milestone.description}</Text> : null}
            {milestone.ownerId ? <Text style={styles.muted}>Owner: {ownerNameOf(milestone.ownerId)}</Text> : null}

            <View style={{ gap: 8 }}>
              <Text style={styles.muted}>{progress.total > 0 ? `${progress.done} of ${progress.total} linked ${progress.total === 1 ? 'task' : 'tasks'} done` : 'No tasks linked yet'}</Text>
              {progress.total > 0 ? <ProjectProgressBar value={progress.percent} color={progress.percent === 100 ? '#047857' : undefined} accessibilityLabel={`${milestone.name} progress`} /> : null}
            </View>

            {linked.length > 0 ? (
              <View style={styles.linkedList}>
                {linked.slice(0, MAX_LINKED_SHOWN).map((task) => (
                  <Pressable key={task.id} onPress={() => onOpenTask(task)} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityLabel={`${task.title}, ${statusOfTask(workflow, task).name}`} style={styles.linkedRow}>
                    {task.status === 'done' ? <CheckCircle2 size={16} color={colors.accentText} /> : <View style={styles.openDot} />}
                    <Text numberOfLines={1} style={[styles.linkedTitle, task.status === 'done' && styles.nameDone]}>{task.title}</Text>
                    <ChevronRight size={16} color={colors.mutedText} />
                  </Pressable>
                ))}
                {linked.length > MAX_LINKED_SHOWN ? (
                  <Pressable onPress={() => onOpenFiltered({ milestoneIds: [milestone.id] })} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityLabel={`See all ${linked.length} tasks of ${milestone.name}`} style={styles.linkedRow}>
                    <Text style={{ color: colors.accentText, fontSize: 14, fontWeight: '700' }}>See all {linked.length}</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {canEdit && !milestone.completed ? <ProjectButton label="Add task" variant="secondary" isCompact icon={<Plus size={16} color={colors.text} />} onPress={() => onAddTask(milestone.id)} accessibilityLabel={`Add a task to ${milestone.name}`} /> : null}
          </View>
        );
      })}

      <Modal visible={isFormOpen} animationType="slide" onRequestClose={closeForm}><ReadableColumn>
        <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.canvas }}>
          <ProjectScreenHeader
            title={editing ? 'Edit milestone' : 'Add milestone'}
            onBack={closeForm}
            right={<ProjectIconButton accessibilityLabel="Close" onPress={closeForm}><X size={22} color={colors.icon} /></ProjectIconButton>}
          />
          <KeyboardSafeView style={{ flex: 1 }}>
            <SafeAreaView /* discipline-exempt safe-area-edges: the header above applies the top inset */ edges={['left', 'right']} style={{ flex: 1 }}>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: PROJECT_GUTTER, gap: 16 }}>
                <View style={{ gap: 8 }}>
                  <Text style={styles.label}>Milestone name *</Text>
                  <TextInput value={name} onChangeText={setName} maxLength={120} editable={!saving} placeholder="e.g. Venue booked" placeholderTextColor={colors.mutedText} accessibilityLabel="Milestone name" style={styles.input} />
                </View>
                <View style={{ gap: 8 }}>
                  <Text style={styles.label}>What does done look like? (optional)</Text>
                  <TextInput value={description} onChangeText={setDescription} maxLength={DESCRIPTION_LIMIT} multiline editable={!saving} placeholder="e.g. The contract is signed and the deposit is paid" placeholderTextColor={colors.mutedText} accessibilityLabel="What does done look like? Optional" style={[styles.input, styles.tall]} />
                </View>
                <DateTimeField label="Target date" mode="date" placeholder="No date" value={dueDate} onChange={setDueDate} onClear={() => setDueDate(null)} />
                <View style={{ gap: 8 }}>
                  <Text style={styles.label}>Owner (optional)</Text>
                  <Pressable disabled={saving} onPress={() => setIsChoosingOwner(true)} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityLabel={`Owner: ${ownerId ? ownerNameOf(ownerId) : 'nobody'}. Change`} style={[styles.input, styles.pickField]}>
                    <Text numberOfLines={1} style={{ flex: 1, color: ownerId ? colors.text : colors.mutedText, fontSize: 15 }}>{ownerId ? ownerNameOf(ownerId) : 'No owner'}</Text>
                    <ChevronRight size={18} color={colors.mutedText} />
                  </Pressable>
                </View>
                <View style={{ gap: 8 }}>
                  <Text style={styles.label}>Colour</Text>
                  <ProjectColorPicker value={color} onChange={setColor} disabled={saving} />
                </View>
                <Text style={styles.muted}>Link tasks to it from a task&apos;s details, or with “Add task” on the milestone.</Text>
              </ScrollView>
            </SafeAreaView>
            <View style={[styles.bar, { paddingBottom: Math.max(12, insets.bottom) }]}>
              <ProjectButton label={editing ? 'Save' : 'Add milestone'} busyLabel={editing ? 'Saving…' : 'Adding…'} isBusy={saving} onPress={() => void handleSave()} />
            </View>
          </KeyboardSafeView>
          <PeopleSheet visible={isChoosingOwner} title="Milestone owner" people={people} currentUserId={currentUserId} selectedIds={ownerId ? [ownerId] : []} isMultiple={false} onChange={(ids) => setOwnerId(ids[0] ?? '')} onClose={() => setIsChoosingOwner(false)} />
          <AppToastHost isInSheet />
        </GestureHandlerRootView>
      </ReadableColumn></Modal>

      <ProjectActionSheet visible={menuTarget !== null} title={menuTarget?.name ?? ''} onClose={() => setMenuTarget(null)}>
        {menuTarget ? <>
          <ProjectSheetRow label="Edit" icon={<Pencil size={18} color={colors.icon} />} onPress={() => { setMenuTarget(null); afterModalClose(() => handleStartEdit(menuTarget)); }} />
          <ProjectSheetRow label={menuTarget.completed ? 'Reopen' : 'Mark complete'} icon={menuTarget.completed ? <RotateCcw size={18} color={colors.icon} /> : <CheckCircle2 size={18} color={colors.icon} />} onPress={() => { setMenuTarget(null); void handleToggle(menuTarget); }} />
          <ProjectSheetRow label="Delete" tone="danger" icon={<Trash2 size={18} color={colors.destructiveText} />} onPress={() => { setMenuTarget(null); afterModalClose(() => setDeleteTarget(menuTarget)); }} />
        </> : null}
      </ProjectActionSheet>

      <CustomModal
        visible={deleteTarget !== null}
        type="danger"
        title="Delete milestone?"
        message={`${deleteTarget?.name ?? 'This milestone'} will be removed. Its tasks stay in the project.`}
        confirmText="Delete"
        cancelText="Keep"
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteTarget(null)}
        onClose={() => setDeleteTarget(null)}
      />
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  dot: { width: 12, height: 12, borderRadius: 6, marginTop: 5 },
  name: { color: colors.text, fontSize: 16, fontWeight: '800', lineHeight: 21 },
  nameDone: { color: colors.mutedText, textDecorationLine: 'line-through' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  muted: { color: colors.mutedText, fontSize: 13, lineHeight: 18 },
  linkedList: { gap: 0, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: 4 },
  linkedRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, borderRadius: 8, overflow: 'hidden' },
  openDot: { width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: colors.mutedText, marginHorizontal: 1 },
  linkedTitle: { flex: 1, color: colors.text, fontSize: 14 },
  label: { color: colors.secondaryText, fontSize: 13, fontWeight: '700' },
  input: { minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, fontSize: 15 },
  tall: { minHeight: 88, paddingVertical: 12, textAlignVertical: 'top' },
  pickField: { flexDirection: 'row', alignItems: 'center', gap: 8, overflow: 'hidden' },
  bar: { paddingHorizontal: PROJECT_GUTTER, paddingTop: 12, backgroundColor: colors.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
});
