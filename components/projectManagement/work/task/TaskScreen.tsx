import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AlarmClock, ChevronDown, ChevronUp, Eye, MoreVertical, X } from 'lucide-react-native';
import { ProjectIconButton, ProjectSegmented } from '@/components/projectManagement/ProjectUiParts';
import ReminderSheet from '@/components/projectManagement/work/pickers/ReminderSheet';
import { peopleOfTeam } from '@/components/projectManagement/work/pickers/pickerPeople';
import TaskActivity from '@/components/projectManagement/work/task/TaskActivity';
import TaskDetails from '@/components/projectManagement/work/task/TaskDetails';
import TaskMenuSheet from '@/components/projectManagement/work/task/TaskMenuSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useProjectTaskActions } from '@/lib/hooks/useProjectTaskActions';
import { useProjectTaskWatch } from '@/lib/hooks/useProjectTaskWatch';
import { projectPermissions } from '@/lib/services/ProjectPermissionMatrix';
import type { ActiveTaskTimer, Comment, Milestone, ProjectRecord, Task, TeamMember } from '@/lib/types/project';

export type TaskTab = 'details' | 'activity';
export type TaskScreenProps = {
  task: Task;
  project: ProjectRecord;
  /** The project's people, invited ones included (useProjectMembers keeps them live). */
  teamMembers: TeamMember[];
  milestones: Milestone[];
  /** All of the project's tasks, for "Waits on". */
  tasks: Task[];
  currentUserId: string;
  /** Whether the project can be changed at all; the task's own rule is checked here. */
  canWrite: boolean;
  writeBlockedReason: string;
  activeTimer: ActiveTaskTimer | null;
  /** 'activity' opens on the comments, such as from a comment notice. */
  initialTab?: TaskTab;
  onClose: () => void;
  onOpenTask: (task: Task) => void;
  /** The tasks before and after this one in the view it was opened from. Left out when it is not in that view. */
  neighbours?: { previous: Task | null; next: Task | null };
};

/**
 * Everything about one task, without a frame: TaskDetailSheet shows it as a full-height sheet, a route can show it as
 * a screen. Give it key={task.id} so nothing typed carries over to another task.
 */
export default function TaskScreen({ task, project, teamMembers, milestones, tasks, currentUserId, canWrite: canWriteProject, writeBlockedReason: projectBlockedReason, activeTimer, initialTab = 'details', onClose, onOpenTask, neighbours }: TaskScreenProps) {
  const { colors } = useAppTheme();
  const [tab, setTab] = useState<TaskTab>(initialTab);
  const [openSheet, setOpenSheet] = useState<'menu' | 'reminder' | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [editingComment, setEditingComment] = useState<Comment | null>(null);
  const actions = useProjectTaskActions(project, teamMembers);
  const watch = useProjectTaskWatch(project.id, task.id);
  const memberById = useMemo(() => new Map(teamMembers.map((member) => [member.id, member])), [teamMembers]);
  const people = useMemo(() => peopleOfTeam(teamMembers), [teamMembers]);
  // Contributors change only the tasks they made or are on, and never archive; anyone who works here may comment.
  const canWrite = canWriteProject && !task.archived && projectPermissions.canEditTask(project.role, currentUserId, task);
  const canComment = canWriteProject && !task.archived && projectPermissions.can(project.role, 'task.comment');
  const canDuplicate = canWriteProject && projectPermissions.can(project.role, 'task.create');
  const canArchive = canWriteProject && !task.archived && projectPermissions.can(project.role, 'task.delete');
  const blockedReason = task.archived ? 'This task is archived.' : canWriteProject && !canWrite && projectPermissions.can(project.role, 'task.edit_own')
    ? 'As a contributor you can change only the tasks you created or are assigned to.' : projectBlockedReason;
  const commentCount = task.commentCount ?? task.comments.length;

  return (
    <View style={{ flex: 1 }}>
      <View style={styles.header}>
        <ProjectIconButton size={44} accessibilityLabel="Close task" onPress={onClose}><X size={22} color={colors.icon} /></ProjectIconButton>
        {neighbours ? (
          <>
            <ProjectIconButton size={44} isDisabled={!neighbours.previous} accessibilityLabel={neighbours.previous ? `Previous task, ${neighbours.previous.title}` : 'No previous task'} onPress={() => { if (neighbours.previous) onOpenTask(neighbours.previous); }}><ChevronUp size={22} color={neighbours.previous ? colors.icon : colors.border} /></ProjectIconButton>
            <ProjectIconButton size={44} isDisabled={!neighbours.next} accessibilityLabel={neighbours.next ? `Next task, ${neighbours.next.title}` : 'No next task'} onPress={() => { if (neighbours.next) onOpenTask(neighbours.next); }}><ChevronDown size={22} color={neighbours.next ? colors.icon : colors.border} /></ProjectIconButton>
          </>
        ) : null}
        <View style={{ flex: 1 }} />
        {watch.watching !== null && !task.archived ? (
          <ProjectIconButton size={44} isDisabled={watch.working} accessibilityLabel={watch.watching ? 'Stop watching this task' : 'Watch this task'} accessibilityHint="Watching tells you about status changes" onPress={() => void watch.toggle()}>
            <Eye size={20} color={watch.watching ? colors.accentText : colors.icon} fill={watch.watching ? colors.successSurface : 'none'} />
          </ProjectIconButton>
        ) : null}
        {!task.archived ? <ProjectIconButton size={44} accessibilityLabel="Remind me about this task" onPress={() => setOpenSheet('reminder')}><AlarmClock size={20} color={colors.icon} /></ProjectIconButton> : null}
        {canDuplicate || !task.archived ? <ProjectIconButton size={44} accessibilityLabel="More actions" onPress={() => setOpenSheet('menu')}><MoreVertical size={20} color={colors.icon} /></ProjectIconButton> : null}
      </View>
      <View style={styles.tabs}>
        <ProjectSegmented accessibilityLabel="Task" value={tab} onChange={setTab} options={[{ value: 'details', label: 'Details' }, { value: 'activity', label: 'Activity', ...(commentCount > 0 ? { count: commentCount } : {}) }]} />
      </View>
      {tab === 'details' ? (
        <TaskDetails task={task} project={project} members={teamMembers} memberById={memberById} milestones={milestones} tasks={tasks} currentUserId={currentUserId} canWrite={canWrite} writeBlockedReason={blockedReason} activeTimer={activeTimer} actions={actions} onOpenTask={onOpenTask} onClose={onClose} />
      ) : (
        <TaskActivity projectId={project.id} task={task} members={teamMembers} memberById={memberById} milestones={milestones} currentUserId={currentUserId} canComment={canComment} draft={commentDraft} onChangeDraft={setCommentDraft} editing={editingComment} onChangeEditing={setEditingComment} />
      )}
      <TaskMenuSheet visible={openSheet === 'menu'} task={task} project={project} members={teamMembers} canDuplicate={canDuplicate} canArchive={canArchive} actions={actions} onClose={() => setOpenSheet(null)} onRemoved={onClose} />
      <ReminderSheet visible={openSheet === 'reminder'} currentUserId={currentUserId} task={{ projectId: project.id, taskId: task.id, title: task.title, dueDate: task.dueDate }} people={people} onClose={() => setOpenSheet(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  tabs: { paddingHorizontal: 16, paddingBottom: 8 },
});
