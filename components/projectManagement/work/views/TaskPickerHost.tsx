import { useEffect, useMemo, useRef } from 'react';
import DateSheet from '@/components/projectManagement/work/pickers/DateSheet';
import PeopleSheet from '@/components/projectManagement/work/pickers/PeopleSheet';
import { peopleOfTeam } from '@/components/projectManagement/work/pickers/pickerPeople';
import PrioritySheet from '@/components/projectManagement/work/pickers/PrioritySheet';
import StatusSheet from '@/components/projectManagement/work/pickers/StatusSheet';
import MilestoneSheet from '@/components/projectManagement/work/task/MilestoneSheet';
import type { ProjectViewContext, TaskPickerKind } from '@/components/projectManagement/work/views/projectViewContext';
import { showUndoToast } from '@/components/ui/UndoToast';
import { useProjectInvite } from '@/lib/hooks/useProjectInvite';
import { projectBulkUndoRules } from '@/lib/services/ProjectBulkUndoRules';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectPermissions } from '@/lib/services/ProjectPermissionMatrix';
import { PRIORITY_NAMES } from '@/lib/services/ProjectTaskFilterRules';
import type { Task, TaskFieldUpdate, TeamMember } from '@/lib/types/project';
import { statusOfTask, type BulkTaskPatch } from '@/lib/types/projectWork';

export type TaskPickTarget = { taskIds: string[]; kind: TaskPickerKind };
type TaskPickerHostProps = {
  target: TaskPickTarget | null;
  context: ProjectViewContext;
  /** Everyone in the project, invited people included. */
  teamMembers: TeamMember[];
  /** Opens the project's own statuses; left out for people who may not change them. */
  onEditStatuses?: () => void;
  onClose: () => void;
};

/** The value all tasks share, or null when they differ. */
function common<TValue>(tasks: readonly Task[], read: (task: Task) => TValue): TValue | null {
  if (tasks.length === 0) return null;
  const first = read(tasks[0]);
  return tasks.every((task) => read(task) === first) ? first : null;
}

/** The sheets that change a value of one task or of several, from any view. A choice is saved at once and can be taken back. */
export default function TaskPickerHost({ target, context, teamMembers, onEditStatuses, onClose }: TaskPickerHostProps) {
  const { source, actions, milestones, project } = context;
  const invite = useProjectInvite(project.id);
  const onInvite = context.canWrite && projectPermissions.can(project.role, 'project.manage_members') ? invite : undefined;
  const people = useMemo(() => peopleOfTeam(teamMembers), [teamMembers]);
  // Read again from the live list, so the sheet never works from an old copy.
  const tasks = target ? context.tasks.filter((task) => target.taskIds.includes(task.id)) : [];
  const [only] = tasks;
  const isBulk = tasks.length > 1;
  const kind = tasks.length > 0 ? target?.kind : undefined;

  // Undo runs later and starts from the versions the tasks have then.
  const liveTasks = useRef(context.tasks);
  useEffect(() => { liveTasks.current = context.tasks; }, [context.tasks]);

  const save = async (updates: TaskFieldUpdate, patch: BulkTaskPatch, message: string): Promise<void> => {
    if (!isBulk) {
      const previous = projectBulkUndoRules.before(only, updates);
      if (await actions.update(only, updates)) showUndoToast(message, () => void actions.update(only, previous));
      return;
    }
    // The tasks stay chosen, so more than one thing can be changed.
    const changed = new Set((await actions.bulkUpdate(tasks, patch))?.filter((result) => result.ok).map((result) => result.taskId));
    if (changed.size === 0) return;
    const { groups, single } = projectBulkUndoRules.undoOf(tasks.filter((task) => changed.has(task.id)), patch);
    showUndoToast(`${changed.size} ${changed.size === 1 ? 'task' : 'tasks'} changed`, () => {
      groups.forEach((group) => void actions.bulkUpdate(liveTasks.current.filter((task) => group.taskIds.includes(task.id)), group.patch));
      single.forEach((entry) => void actions.update({ id: entry.taskId }, entry.updates));
    });
  };
  const latestStart = tasks.reduce((latest, task) => ((task.startDate ?? '') > latest ? task.startDate ?? '' : latest), '');
  return (
    <>
      <StatusSheet visible={kind === 'status'} workflow={source.workflow} selectedId={common(tasks, (task) => statusOfTask(source.workflow, task).id) ?? ''} onEditStatuses={onEditStatuses} onClose={onClose}
        onSelect={(status) => { const change = projectInsightRules.statusChange(source.workflow, status); void save(change, change, `Moved to ${status.name}`); }} />
      <DateSheet visible={kind === 'dueDate'} title={isBulk ? `Due date for ${tasks.length} tasks` : 'Due date'} value={common(tasks, (task) => task.dueDate || '') ?? ''} minimum={latestStart} onClose={onClose}
        onSelect={(dueDate) => void save({ dueDate }, { dueDate: dueDate || null }, dueDate ? `Due ${projectInsightRules.shortDate(dueDate)}` : 'Due date removed')} />
      <DateSheet visible={kind === 'startDate' && !isBulk} title="Start date" value={only?.startDate} onClose={onClose}
        onSelect={(startDate) => void save({ startDate, ...(startDate && only?.dueDate && only.dueDate < startDate ? { dueDate: startDate } : {}) }, {}, startDate ? `Starts ${projectInsightRules.shortDate(startDate)}` : 'Start date removed')} />
      <PrioritySheet visible={kind === 'priority'} value={common(tasks, (task) => task.priority)} onClose={onClose} onSelect={(priority) => void save({ priority }, { priority }, `${PRIORITY_NAMES[priority]} priority`)} />
      <MilestoneSheet visible={kind === 'milestone'} projectId={project.id} milestones={milestones} selectedId={common(tasks, (task) => task.milestoneId ?? '') ?? 'several'} canAdd={context.canWrite && projectPermissions.can(project.role, 'milestone.manage')} onClose={onClose}
        onSelect={(milestoneId) => void save({ milestoneId }, { milestoneId }, 'Milestone changed')} />
      {isBulk ? (
        <PeopleSheet visible={kind === 'people'} title={`Add people to ${tasks.length} tasks`} people={people} currentUserId={source.currentUserId} selectedIds={[]} onlyMe={!source.canAssignOthers} onInvite={onInvite} onClose={onClose}
          onChange={(addAssignees) => { if (addAssignees.length > 0) void save({}, { addAssignees }, ''); }} />
      ) : (
        <PeopleSheet visible={kind === 'people'} people={people} currentUserId={source.currentUserId} selectedIds={only ? projectInsightRules.assigneesOf(only) : []} onlyMe={!source.canAssignOthers} isEveryone={only?.assignedToAll === true} onInvite={onInvite} onClose={onClose}
          onSelectEveryone={() => void save({ assignee: '', assignees: [], assignedToAll: true }, {}, 'Given to everyone')}
          onChange={(assignees) => void save({ assignee: assignees[0] ?? '', assignees, assignedToAll: false }, {}, assignees.length > 0 ? 'People changed' : 'Nobody is on it now')} />
      )}
    </>
  );
}
