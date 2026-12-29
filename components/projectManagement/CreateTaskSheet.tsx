import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CalendarDays, UserRound } from 'lucide-react-native';
import { ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import { PRIORITY_OPTIONS } from '@/components/projectManagement/projectFormat';
import DateSheet from '@/components/projectManagement/work/pickers/DateSheet';
import PeopleSheet from '@/components/projectManagement/work/pickers/PeopleSheet';
import { peopleLabel, peopleOfTeam } from '@/components/projectManagement/work/pickers/pickerPeople';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import PrioritySheet from '@/components/projectManagement/work/pickers/PrioritySheet';
import RepeatSheet from '@/components/projectManagement/work/pickers/RepeatSheet';
import StatusMark from '@/components/projectManagement/work/pickers/StatusMark';
import StatusSheet from '@/components/projectManagement/work/pickers/StatusSheet';
import DependenciesSheet from '@/components/projectManagement/work/task/DependenciesSheet';
import EstimateSheet from '@/components/projectManagement/work/task/EstimateSheet';
import MilestoneSheet from '@/components/projectManagement/work/task/MilestoneSheet';
import NewTaskOptions, { type NewTaskPicker } from '@/components/projectManagement/work/task/NewTaskOptions';
import TagsSheet from '@/components/projectManagement/work/task/TagsSheet';
import TemplateSheet from '@/components/projectManagement/work/task/TemplateSheet';
import ValueChip from '@/components/projectManagement/work/task/ValueChip';
import PriorityFlag from '@/components/projectManagement/work/pickers/PriorityFlag';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useNewTask } from '@/lib/hooks/useNewTask';
import { useProjectInvite } from '@/lib/hooks/useProjectInvite';
import { useProjectMembers } from '@/lib/hooks/useProjectMembers';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectPermissions } from '@/lib/services/ProjectPermissionMatrix';
import { projectService } from '@/lib/services/ProjectService';
import type { Milestone, ProjectRecord, Status, Task, TaskTemplate, TeamMember } from '@/lib/types/project';

type CreateTaskSheetProps = {
  visible: boolean;
  project: ProjectRecord;
  currentUserId: string;
  teamMembers: TeamMember[];
  tasks: Task[];
  milestones: Milestone[];
  taskTemplates: TaskTemplate[];
  /** Fixed status the task starts in, or one of the project's own by ID (a board column's "Add task"). */
  initialStatus?: Status;
  initialStatusId?: string;
  /** Milestone the task starts linked to (a milestone's "Add task"). */
  initialMilestoneId?: string;
  /** 'YYYY-MM-DD' (a calendar day's "Add task"). */
  initialDueDate?: string;
  onClose: () => void;
  onCreated: () => void;
};

/**
 * New task: a title, then who, when and how urgent as chips. The rest is under "More options". Stays mounted between
 * openings, so a title typed and not saved is still there.
 */
export default function CreateTaskSheet({ visible, project, currentUserId, teamMembers, tasks, milestones, taskTemplates, initialStatus, initialStatusId, initialMilestoneId, initialDueDate, onClose, onCreated }: CreateTaskSheetProps) {
  const { colors } = useAppTheme();
  const { members } = useProjectMembers(visible ? project.id : null, teamMembers);
  const form = useNewTask({ project, members, currentUserId, onCreated });
  const { values, change } = form;
  const invite = useProjectInvite(project.id);
  const [picker, setPicker] = useState<NewTaskPicker | null>(null);
  const [isShowingMore, setIsShowingMore] = useState(false);
  const people = useMemo(() => peopleOfTeam(members), [members]);
  const workflow = useMemo(() => projectInsightRules.workflowOf(project), [project]);
  const status = workflow.find((entry) => entry.id === values.statusId) ?? workflow.find((entry) => entry.category === 'todo') ?? workflow[0];
  const today = projectInsightRules.today();
  const nameOf = (id: string): string => people.find((person) => person.id === id)?.name ?? 'Former member';
  // With nobody picked a project may still give the task to its lead; say so here instead of surprising them later.
  const leadId = values.assignees.length === 0 && !values.assignedToAll ? projectService.defaultAssignee(project, members) : '';
  const isOnlyMe = !projectPermissions.can(project.role, 'task.assign_any');

  // Each opening starts in the column, milestone or day it was opened from.
  useEffect(() => {
    if (!visible) return;
    const start = workflow.find((entry) => entry.id === initialStatusId) ?? workflow.find((entry) => entry.category === (initialStatus ?? 'todo'));
    change({ statusId: start?.id ?? '', milestoneId: initialMilestoneId ?? '', ...(initialDueDate ? { dueDate: initialDueDate } : {}) });
    // Only when it opens: a live change to the project must not reset what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialStatus, initialStatusId, initialMilestoneId, initialDueDate]);

  const handleClose = (): void => {
    if (form.isSaving) return;
    setPicker(null);
    onClose();
  };
  const handleSave = async (): Promise<void> => {
    if (!await form.save()) return;
    setIsShowingMore(false);
    onClose();
  };
  const closePicker = (): void => setPicker(null);

  return (
    <PickerSheet visible={visible} title="New task" onClose={handleClose} isTall={isShowingMore} isLocked={form.isSaving}>
      <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled">
        <TextInput value={values.title} onChangeText={(title) => change({ title })} onSubmitEditing={() => void handleSave()} autoFocus submitBehavior="submit" returnKeyType="done" maxLength={200} multiline placeholder="What needs to be done?" placeholderTextColor={colors.mutedText} accessibilityLabel="Task title" style={[styles.title, { color: colors.text }]} />
        <View style={styles.chips}>
          <ValueChip name="Assigned to" icon={<UserRound size={18} color={colors.icon} />} label={values.assignedToAll ? 'Everyone' : leadId ? `Goes to ${leadId === currentUserId ? 'me' : nameOf(leadId)}` : peopleLabel(values.assignees, nameOf, currentUserId) || 'Nobody'} isEmpty={!values.assignedToAll && values.assignees.length === 0 && !leadId} onPress={() => setPicker('people')} />
          <ValueChip name="Due date" icon={<CalendarDays size={18} color={colors.icon} />} label={projectInsightRules.dueLabel(values.dueDate, today)?.label ?? 'Due date'} isEmpty={!values.dueDate} onPress={() => setPicker('dueDate')} />
          <ValueChip name="Priority" icon={<PriorityFlag priority={values.priority} size={18} />} label={PRIORITY_OPTIONS.find((option) => option.value === values.priority)?.label ?? ''} onPress={() => setPicker('priority')} />
          <ValueChip name="Status" icon={<StatusMark status={status} size={18} />} label={status.name} onPress={() => setPicker('status')} />
        </View>
        {isShowingMore ? <NewTaskOptions values={values} milestones={milestones} templates={taskTemplates} canAttach={project.isOwner === true} onChange={change} onOpenPicker={setPicker} /> : null}
      </ScrollView>
      {form.error ? <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructiveText }]}>{form.error}</Text> : null}
      <View style={styles.footer}>
        {isShowingMore ? null : <ProjectButton label="More options" variant="secondary" isDisabled={form.isSaving} onPress={() => setIsShowingMore(true)} />}
        <ProjectButton label="Add task" isBusy={form.isSaving} busyLabel={values.files.length > 0 ? `Uploading ${Math.min(form.uploaded + 1, values.files.length)} of ${values.files.length}` : 'Adding'} isDisabled={!values.title.trim()} onPress={() => void handleSave()} style={{ flex: 1 }} />
      </View>

      <StatusSheet visible={picker === 'status'} workflow={workflow} selectedId={status.id} onSelect={(next) => change({ statusId: next.id })} onClose={closePicker} />
      <PeopleSheet visible={picker === 'people'} people={people} currentUserId={currentUserId} selectedIds={values.assignees} onlyMe={isOnlyMe} isEveryone={values.assignedToAll} onSelectEveryone={() => change({ assignees: [], assignedToAll: true })} onChange={(assignees) => change({ assignees, assignedToAll: false })} onInvite={projectPermissions.can(project.role, 'project.manage_members') ? invite : undefined} onClose={closePicker} />
      <DateSheet visible={picker === 'dueDate'} value={values.dueDate} minimum={values.startDate || today} onSelect={(dueDate) => change({ dueDate })} onClose={closePicker} />
      <DateSheet visible={picker === 'startDate'} title="Start date" value={values.startDate} minimum={today} onSelect={(startDate) => change({ startDate, ...(startDate && values.dueDate && values.dueDate < startDate ? { dueDate: startDate } : {}) })} onClose={closePicker} />
      <PrioritySheet visible={picker === 'priority'} value={values.priority} onSelect={(priority) => change({ priority })} onClose={closePicker} />
      <MilestoneSheet visible={picker === 'milestone'} projectId={project.id} milestones={milestones} selectedId={values.milestoneId} canAdd={projectPermissions.can(project.role, 'milestone.manage')} onSelect={(milestoneId) => change({ milestoneId })} onClose={closePicker} />
      <RepeatSheet visible={picker === 'repeat'} value={values.recurrence} onSelect={(recurrence) => change({ recurrence })} onClose={closePicker} />
      <TagsSheet visible={picker === 'tags'} tags={values.tags} onChange={(tags) => change({ tags })} onClose={closePicker} />
      <EstimateSheet visible={picker === 'estimate'} hours={values.estimatedTime} onChange={(estimatedTime) => change({ estimatedTime })} onClose={closePicker} />
      <DependenciesSheet visible={picker === 'dependencies'} tasks={tasks} workflow={workflow} selectedIds={values.dependencies} canEdit onChange={(dependencies) => change({ dependencies })} onClose={closePicker} />
      <TemplateSheet visible={picker === 'template'} projectId={project.id} templates={taskTemplates} selectedId={values.templateId} onSelect={form.applyTemplate} onClose={closePicker} />
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  title: { minHeight: 48, maxHeight: 120, paddingHorizontal: 16, paddingVertical: 8, fontSize: 18, lineHeight: 25, fontWeight: '600' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  error: { fontSize: 14, lineHeight: 20, paddingHorizontal: 16, paddingVertical: 4 },
  footer: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
});
