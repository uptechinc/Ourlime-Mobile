import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import { CalendarDays, CalendarRange, ChevronDown, Clock, Hourglass, Link2, Milestone as MilestoneIcon, Repeat, Tag, UserRound } from 'lucide-react-native';
import { PROJECT_GUTTER, ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import { PRIORITY_OPTIONS } from '@/components/projectManagement/projectFormat';
import StatusMark from '@/components/projectManagement/work/pickers/StatusMark';
import { peopleLabel } from '@/components/projectManagement/work/pickers/pickerPeople';
import { repeatLabel } from '@/components/projectManagement/work/pickers/RepeatSheet';
import ProjectLinksPanel from '@/components/projectManagement/ProjectLinksPanel';
import MilestoneSheet from '@/components/projectManagement/work/task/MilestoneSheet';
import DependenciesSheet from '@/components/projectManagement/work/task/DependenciesSheet';
import EstimateSheet from '@/components/projectManagement/work/task/EstimateSheet';
import TagsSheet from '@/components/projectManagement/work/task/TagsSheet';
import TaskChecklist from '@/components/projectManagement/work/task/TaskChecklist';
import TaskDescription from '@/components/projectManagement/work/task/TaskDescription';
import TaskFiles from '@/components/projectManagement/work/task/TaskFiles';
import { TaskValueRow } from '@/components/projectManagement/work/task/TaskParts';
import TaskTimeSheet from '@/components/projectManagement/work/task/TaskTimeSheet';
import DateSheet from '@/components/projectManagement/work/pickers/DateSheet';
import PeopleSheet from '@/components/projectManagement/work/pickers/PeopleSheet';
import { peopleOfTeam } from '@/components/projectManagement/work/pickers/pickerPeople';
import PrioritySheet from '@/components/projectManagement/work/pickers/PrioritySheet';
import RepeatSheet from '@/components/projectManagement/work/pickers/RepeatSheet';
import StatusSheet from '@/components/projectManagement/work/pickers/StatusSheet';
import PriorityFlag from '@/components/projectManagement/work/pickers/PriorityFlag';
import { showUndoToast } from '@/components/ui/UndoToast';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useProjectInvite } from '@/lib/hooks/useProjectInvite';
import type { ProjectTaskActions } from '@/lib/hooks/useProjectTaskActions';
import { useSaveOnLeave } from '@/lib/hooks/useSaveOnLeave';
import { projectBulkUndoRules } from '@/lib/services/ProjectBulkUndoRules';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectPermissions } from '@/lib/services/ProjectPermissionMatrix';
import { projectScheduleRules } from '@/lib/services/ProjectScheduleRules';
import { PRIORITY_NAMES } from '@/lib/services/ProjectTaskFilterRules';
import { statusOfTask } from '@/lib/types/projectWork';
import type { ActiveTaskTimer, Milestone, ProjectRecord, Task, TaskFieldUpdate, TeamMember } from '@/lib/types/project';

type TaskDetailsProps = {
  task: Task;
  project: ProjectRecord;
  members: TeamMember[];
  memberById: ReadonlyMap<string, TeamMember>;
  milestones: Milestone[];
  tasks: Task[];
  currentUserId: string;
  canWrite: boolean;
  writeBlockedReason: string;
  activeTimer: ActiveTaskTimer | null;
  actions: ProjectTaskActions;
  onOpenTask: (task: Task) => void;
  /** Closes the task, before another screen opens. */
  onClose: () => void;
};
type Picker =
  | { kind: 'status' | 'people' | 'priority' | 'dueDate' | 'startDate' | 'milestone' | 'repeat' | 'estimate' | 'tags' | 'dependencies' | 'time' }
  | { kind: 'stepPerson' | 'stepDate'; subTaskId: string };

/** The Details tab: title, one row per value, description, checklist and files. */
export default function TaskDetails({ task, project, members, memberById, milestones, tasks, currentUserId, canWrite, writeBlockedReason, activeTimer, actions, onOpenTask, onClose }: TaskDetailsProps) {
  const { colors } = useAppTheme();
  const [picker, setPicker] = useState<Picker | null>(null);
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [isShowingMore, setIsShowingMore] = useState(false);
  const invite = useProjectInvite(project.id);
  const people = useMemo(() => peopleOfTeam(members), [members]);
  const tasksById = useMemo(() => projectInsightRules.indexById(tasks), [tasks]);
  const workflow = projectInsightRules.workflowOf(project);
  const status = statusOfTask(workflow, task);
  const assignees = projectInsightRules.assigneesOf(task);
  const due = projectInsightRules.dueLabel(task.dueDate, projectInsightRules.today(), !projectInsightRules.isOpen(task));
  const isOnlyMe = !projectPermissions.can(project.role, 'task.assign_any');
  const canInvite = projectPermissions.can(project.role, 'project.manage_members');
  const dependencyIds = task.dependencies ?? [];
  const waitingOn = projectInsightRules.openDependencies(task, tasksById).length;
  const milestoneName = milestones.find((milestone) => milestone.id === task.milestoneId)?.name ?? '';
  const isRunningHere = activeTimer?.taskId === task.id && activeTimer.projectId === project.id;
  const step = picker && 'subTaskId' in picker ? task.subTasks.find((subTask) => subTask.id === picker.subTaskId) : undefined;

  // When the tasks it waits on are due, worked out from the loaded tasks (the server keeps the same in task.schedule).
  const plan = projectScheduleRules.derive(task, dependencyIds.flatMap((id) => { const entry = tasksById.get(id); return entry && !entry.archived ? [{ id, status: entry.status, dueDate: entry.dueDate || null, available: true }] : []; }));
  const planNote = plan.earliestStart ? `The last one is due ${projectInsightRules.shortDate(plan.earliestStart)}${plan.conflict ? ', after this task starts. Move its dates or theirs.' : '.'}` : '';

  const save = (updates: TaskFieldUpdate, expectedVersion?: number): Promise<boolean> => actions.update(task, updates, expectedVersion);
  /** A choice from one of the sheets, which can be taken back like in the lists. */
  const choose = async (updates: TaskFieldUpdate, message: string): Promise<void> => {
    const previous = projectBulkUndoRules.before(task, updates);
    if (await save(updates)) showUndoToast(message, () => void save(previous));
  };
  const handleSaveTitle = async (): Promise<void> => {
    const title = titleDraft?.replace(/\s+/g, ' ').trim() ?? '';
    setTitleDraft(null);
    if (title && title !== task.title && !await save({ title })) setTitleDraft(title);
  };
  useSaveOnLeave(() => void handleSaveTitle());
  const row = (kind: Exclude<Picker['kind'], 'stepPerson' | 'stepDate'>) => ({ isDisabled: !canWrite, onPress: () => setPicker({ kind }) });
  const closePicker = (): void => setPicker(null);

  const extras = [
    { id: 'startDate', hasValue: Boolean(task.startDate), node: <TaskValueRow key="startDate" label="Start date" value={projectInsightRules.shortDate(task.startDate)} icon={<CalendarRange size={20} color={colors.icon} />} {...row('startDate')} /> },
    { id: 'milestone', hasValue: Boolean(milestoneName), node: <TaskValueRow key="milestone" label="Milestone" value={milestoneName} icon={<MilestoneIcon size={20} color={colors.icon} />} {...row('milestone')} /> },
    { id: 'dependencies', hasValue: dependencyIds.length > 0, node: <TaskValueRow key="dependencies" label="Waits on" value={dependencyIds.length === 0 ? '' : waitingOn > 0 ? `${waitingOn} open of ${dependencyIds.length}` : `${dependencyIds.length} done`} tone={plan.conflict ? 'danger' : waitingOn > 0 ? 'warning' : 'default'} emptyText="Nothing" icon={<Link2 size={20} color={colors.icon} />} isDisabled={!canWrite && dependencyIds.length === 0} onPress={() => setPicker({ kind: 'dependencies' })} /> },
    { id: 'repeat', hasValue: Boolean(task.recurrence), node: <TaskValueRow key="repeat" label="Repeat" value={repeatLabel(task.recurrence)} emptyText="Does not repeat" icon={<Repeat size={20} color={colors.icon} />} {...row('repeat')} /> },
    { id: 'tags', hasValue: task.tags.length > 0, node: <TaskValueRow key="tags" label="Tags" value={task.tags.join(', ')} icon={<Tag size={20} color={colors.icon} />} {...row('tags')} /> },
    { id: 'estimate', hasValue: task.estimatedTime > 0, node: <TaskValueRow key="estimate" label="Estimate" value={task.estimatedTime > 0 ? `${task.estimatedTime} h` : ''} icon={<Hourglass size={20} color={colors.icon} />} {...row('estimate')} /> },
    { id: 'time', hasValue: isRunningHere, node: <TaskValueRow key="time" label="Your time" value={isRunningHere ? 'Timer running' : 'Track or view'} icon={<Clock size={20} color={colors.icon} />} onPress={() => setPicker({ kind: 'time' })} /> },
  ];
  const shownExtras = isShowingMore ? extras : extras.filter((extra) => extra.hasValue);

  return (
    <>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {canWrite ? (
          <TextInput value={titleDraft ?? task.title} onFocus={() => setTitleDraft((current) => current ?? task.title)} onChangeText={setTitleDraft} onBlur={() => void handleSaveTitle()} multiline submitBehavior="blurAndSubmit" returnKeyType="done" maxLength={200} accessibilityLabel="Task title" style={[styles.title, { color: colors.text }]} />
        ) : <Text accessibilityRole="header" selectable style={[styles.title, { color: colors.text }]}>{task.title}</Text>}
        {!canWrite && writeBlockedReason ? <Text style={[styles.note, { color: colors.mutedText }]}>{writeBlockedReason}</Text> : null}

        <TaskValueRow label="Status" value={status.name} icon={<StatusMark status={status} />} {...row('status')} />
        <TaskValueRow label="Assigned to" value={task.assignedToAll ? 'Everyone' : peopleLabel(assignees, (id) => memberById.get(id)?.name ?? 'Former member', currentUserId)} emptyText="Nobody" icon={<UserRound size={20} color={colors.icon} />} {...row('people')} />
        <TaskValueRow label="Due date" value={due ? due.label.replace(/^Due (.)/, (_match, first: string) => first.toUpperCase()) : ''} tone={due?.tone === 'danger' ? 'danger' : due?.tone === 'warning' ? 'warning' : 'default'} emptyText="No date" icon={<CalendarDays size={20} color={colors.icon} />} {...row('dueDate')} />
        <TaskValueRow label="Priority" value={PRIORITY_OPTIONS.find((option) => option.value === task.priority)?.label ?? ''} icon={<PriorityFlag priority={task.priority} />} {...row('priority')} />
        {shownExtras.map((extra) => extra.node)}
        {shownExtras.length < extras.length ? <ProjectButton label="More fields" variant="secondary" isCompact icon={<ChevronDown size={16} color={colors.text} />} onPress={() => setIsShowingMore(true)} style={styles.more} /> : null}

        <TaskDescription value={task.description} canWrite={canWrite} onSave={(description) => save({ description })} />
        <TaskChecklist
          task={task} memberById={memberById} canWrite={canWrite} writeBlockedReason={writeBlockedReason}
          onAdd={(title) => actions.addSubTask(task, title)}
          onUpdate={(subTaskId, updates) => void actions.updateSubTask(task, subTaskId, updates)}
          onDelete={(subTaskId) => void actions.deleteSubTask(task, subTaskId)}
          onPickPerson={(subTask) => setPicker({ kind: 'stepPerson', subTaskId: subTask.id })}
          onPickDate={(subTask) => setPicker({ kind: 'stepDate', subTaskId: subTask.id })}
        />
        <TaskFiles projectId={project.id} task={task} memberById={memberById} canWrite={canWrite} />
        <ProjectLinksPanel projectId={project.id} task={task} canManage={canWrite && projectPermissions.can(project.role, 'link.manage')} onBeforeOpen={onClose} />
      </ScrollView>

      <StatusSheet visible={picker?.kind === 'status'} workflow={workflow} selectedId={status.id} onSelect={(next) => void choose(projectInsightRules.statusChange(workflow, next), `Moved to ${next.name}`)} onClose={closePicker} />
      <PeopleSheet visible={picker?.kind === 'people'} people={people} currentUserId={currentUserId} selectedIds={assignees} onlyMe={isOnlyMe} isEveryone={task.assignedToAll === true} onSelectEveryone={() => void choose({ assignee: '', assignees: [], assignedToAll: true }, 'Given to everyone')} onChange={(ids) => void choose({ assignee: ids[0] ?? '', assignees: ids, assignedToAll: false }, ids.length > 0 ? 'People changed' : 'Nobody is on it now')} onInvite={canInvite ? invite : undefined} onClose={closePicker} />
      <DateSheet visible={picker?.kind === 'dueDate'} value={task.dueDate} minimum={task.startDate} onSelect={(dueDate) => void choose({ dueDate }, dueDate ? `Due ${projectInsightRules.shortDate(dueDate)}` : 'Due date removed')} onClose={closePicker} />
      <DateSheet visible={picker?.kind === 'startDate'} title="Start date" value={task.startDate} onSelect={(startDate) => void choose({ startDate, ...(startDate && task.dueDate && task.dueDate < startDate ? { dueDate: startDate } : {}) }, startDate ? `Starts ${projectInsightRules.shortDate(startDate)}` : 'Start date removed')} onClose={closePicker} />
      <PrioritySheet visible={picker?.kind === 'priority'} value={task.priority} onSelect={(priority) => void choose({ priority }, `${PRIORITY_NAMES[priority]} priority`)} onClose={closePicker} />
      <MilestoneSheet visible={picker?.kind === 'milestone'} projectId={project.id} milestones={milestones} selectedId={task.milestoneId ?? ''} canAdd={projectPermissions.can(project.role, 'milestone.manage')} onSelect={(milestoneId) => void choose({ milestoneId }, 'Milestone changed')} onClose={closePicker} />
      <RepeatSheet visible={picker?.kind === 'repeat'} value={task.recurrence} onSelect={(recurrence) => void choose({ recurrence }, 'Repeat changed')} onClose={closePicker} />
      <EstimateSheet visible={picker?.kind === 'estimate'} hours={task.estimatedTime} onChange={(estimatedTime) => void choose({ estimatedTime }, 'Estimate changed')} onClose={closePicker} />
      <TagsSheet visible={picker?.kind === 'tags'} tags={task.tags} onChange={(tags) => void choose({ tags }, 'Tags changed')} onClose={closePicker} />
      <DependenciesSheet visible={picker?.kind === 'dependencies'} tasks={tasks} taskId={task.id} workflow={workflow} selectedIds={dependencyIds} canEdit={canWrite} note={planNote} onChange={(dependencies) => void save({ dependencies }, task.version ?? 0)} onOpenTask={onOpenTask} onClose={closePicker} />
      <TaskTimeSheet visible={picker?.kind === 'time'} projectId={project.id} task={task} currentUserId={currentUserId} canWrite={canWrite} activeTimer={activeTimer} onClose={closePicker} />
      <PeopleSheet visible={picker?.kind === 'stepPerson' && step !== undefined} title="Give this item to" people={people} currentUserId={currentUserId} selectedIds={step?.assignee ? [step.assignee] : []} isMultiple={false} onlyMe={isOnlyMe} onChange={([assignee]) => { if (step) void actions.updateSubTask(task, step.id, { assignee: assignee ?? '' }); }} onInvite={canInvite ? invite : undefined} onClose={closePicker} />
      <DateSheet visible={picker?.kind === 'stepDate' && step !== undefined} title="Item due date" value={step?.dueDate} onSelect={(dueDate) => { if (step) void actions.updateSubTask(task, step.id, { dueDate: dueDate || null }); }} onClose={closePicker} />
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 4, paddingBottom: 40 },
  title: { fontSize: 20, lineHeight: 27, fontWeight: '800', paddingHorizontal: PROJECT_GUTTER, paddingVertical: 8, minHeight: 44 },
  note: { fontSize: 14, lineHeight: 20, paddingHorizontal: PROJECT_GUTTER, paddingBottom: 8 },
  more: { alignSelf: 'flex-start', marginHorizontal: PROJECT_GUTTER, marginVertical: 8 },
});
