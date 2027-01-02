import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { MailOpen, MoreHorizontal, Users } from 'lucide-react-native';
import { toast } from 'sonner-native';
import CreateTaskSheet from '@/components/projectManagement/CreateTaskSheet';
import { ProjectEmptyState, ProjectIconButton, ProjectScreenHeader } from '@/components/projectManagement/ProjectUiParts';
import TaskDetailSheet from '@/components/projectManagement/TaskDetailSheet';
import StatusEditorSheet from '@/components/projectManagement/work/statuses/StatusEditorSheet';
import ProjectMoreSheet, { isViewOn, recordViewLabel } from '@/components/projectManagement/work/views/ProjectMoreSheet';
import ProjectNotices from '@/components/projectManagement/work/views/ProjectNotices';
import ProjectRecordArea from '@/components/projectManagement/work/views/ProjectRecordArea';
import { ProjectLoading, ProjectSignedOut, ProjectUnavailable } from '@/components/projectManagement/work/views/ProjectScreenStates';
import ProjectSheets, { type ProjectSheet } from '@/components/projectManagement/work/views/ProjectSheets';
import ProjectTaskArea from '@/components/projectManagement/work/views/ProjectTaskArea';
import ProjectViewBar from '@/components/projectManagement/work/views/ProjectViewBar';
import type { TaskPickerKind } from '@/components/projectManagement/work/views/projectViewContext';
import TaskListSkeleton from '@/components/projectManagement/work/views/TaskListSkeleton';
import TaskPickerHost, { type TaskPickTarget } from '@/components/projectManagement/work/views/TaskPickerHost';
import CustomModal from '@/components/ui/CustomModal';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import { useAppData } from '@/lib/contexts/AppDataContext';
import { usePageAccess } from '@/lib/contexts/PageAccessContext';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useProjectManagement } from '@/lib/hooks/useProjectManagement';
import { useProjectMembers } from '@/lib/hooks/useProjectMembers';
import { useProjectRecords } from '@/lib/hooks/useProjectRecords';
import { useProjectScreen } from '@/lib/hooks/useProjectScreen';
import { useProjectTaskActions } from '@/lib/hooks/useProjectTaskActions';
import { useProjectViewContext } from '@/lib/hooks/useProjectViewContext';
import { useProjectViewPreferences } from '@/lib/hooks/useProjectViewPreferences';
import { useProjectWorkspaceData } from '@/lib/hooks/useProjectWorkspaceData';
import { useTaskSelection } from '@/lib/hooks/useTaskSelection';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectLifecycleRules } from '@/lib/services/ProjectLifecycleRules';
import { projectModuleRules } from '@/lib/services/ProjectModuleRules';
import { projectPermissions } from '@/lib/services/ProjectPermissionMatrix';
import { projectService } from '@/lib/services/ProjectService';
import { EMPTY_TASK_FILTER, type ProjectTaskFilter } from '@/lib/services/ProjectTaskFilterRules';
import { WORK_VIEWS, projectViewPreferenceService, type ProjectViewId } from '@/lib/services/ProjectViewPreferenceService';
import type { ProjectDeliverable, ProjectRecord, Task, TeamMember } from '@/lib/types/project';

/** from=work: opened from My work, so closing the task goes back there. */
type ScreenParams = { from?: string; id: string; invite?: string; task?: string; view?: string; tab?: string };
type Feedback = { title: string; message: string; type?: 'info' | 'warning' };
const NO_MEMBERS: TeamMember[] = [];
const NO_DELIVERABLES: ProjectDeliverable[] = [];

export default function ProjectBoardScreen() {
  const { id } = useLocalSearchParams<ScreenParams>();
  const { activeUserId } = useAppData();
  if (!activeUserId) return <ProjectSignedOut />;
  return <ProjectGate key={JSON.stringify([activeUserId, id])} projectId={id} userId={activeUserId} />;
}

type ProjectGateProps = { projectId: string; userId: string };

/** Shows the project as soon as there is a copy of it, or says why there is none. */
function ProjectGate({ projectId, userId }: ProjectGateProps) {
  const screen = useProjectScreen({ projectId, userId });
  if (screen.project) return <ProjectWorkspace project={screen.project} currentUserId={userId} screen={screen} />;
  if (screen.isLoading) return <ProjectLoading />;
  return <ProjectUnavailable projectId={projectId} error={screen.loadError ?? 'not-found'} onRetry={screen.retry} />;
}

type ProjectWorkspaceProps = { project: ProjectRecord; currentUserId: string; screen: ReturnType<typeof useProjectScreen> };

function ProjectWorkspace({ project, currentUserId, screen }: ProjectWorkspaceProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { nativeSession } = useAppData();
  const { getDecision } = usePageAccess();
  const { from, invite, task: linkedTaskId, view: linkedView, tab: linkedTab } = useLocalSearchParams<ScreenParams>();
  const projectId = project.id;
  const isMember = project.membershipStatus === 'accepted';
  const modules = useMemo(() => project.modules ?? projectModuleRules.read(undefined), [project.modules]);

  // Data
  const { members: teamMembers } = useProjectMembers(isMember ? projectId : null, NO_MEMBERS);
  const workspace = useProjectWorkspaceData(projectId, currentUserId, isMember);
  const { tasks, milestones, tasksLoaded, milestonesLoaded } = workspace;
  const isLoaded = tasksLoaded && milestonesLoaded;

  // What this person may do now
  const mutationReady = nativeSession.uid === currentUserId && nativeSession.status === 'ready';
  const pageCanMutate = getDecision('/projectManagement').canMutate;
  const [writeCapability, inviteCapability] = useMemo(() => {
    const session = { signedIn: true, sessionReady: mutationReady, pageCanMutate };
    return [projectService.getMutationCapability('create_task', project, session), projectService.getMutationCapability('invite', project, session)];
  }, [mutationReady, pageCanMutate, project]);
  const canWrite = writeCapability.allowed;
  const canEditStatuses = projectPermissions.leads(project.role) && project.status === 'active';

  // Views. A link to a task opens over the view last used here.
  const preferences = useProjectViewPreferences(currentUserId, projectId, linkedTaskId ? null : projectViewPreferenceService.viewFrom(linkedView, linkedTab));
  const view: ProjectViewId = isViewOn(preferences.view, modules) ? preferences.view : 'list';
  const selection = useTaskSelection(tasks);
  const [sheet, setSheet] = useState<ProjectSheet | null>(null);
  const [pickTarget, setPickTarget] = useState<TaskPickTarget | null>(null);
  const [newTask, setNewTask] = useState<{ milestoneId?: string } | null>(null);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [isEditingStatuses, setIsEditingStatuses] = useState(false);
  const [isAddingMilestone, setIsAddingMilestone] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const openTask = openTaskId ? tasks.find((task) => task.id === openTaskId) ?? null : null;

  const records = useProjectRecords({ projectId, isMember, modules, canInvite: inviteCapability.allowed, isShowingPeople: view === 'people' });
  const management = useProjectManagement({ project, tasks, milestones, teamMembers, currentUserId, isSynced: workspace.tasksReady && workspace.milestonesReady, onPatchProject: screen.patchProject, onReload: screen.reload });
  const actions = useProjectTaskActions(project, teamMembers);

  // The order a task was opened from is kept, so finishing it (and it leaving the filter) does not lose the place.
  const shownTaskIds = useRef<readonly string[]>([]);
  const [openedFrom, setOpenedFrom] = useState<readonly string[]>([]);
  const handleShowTasks = useCallback((taskIds: readonly string[]): void => { shownTaskIds.current = taskIds; }, []);
  const handleOpenTask = useCallback((task: Task): void => { setOpenedFrom(shownTaskIds.current); setOpenTaskId(task.id); }, []);
  const handleOpenNextTask = useCallback((task: Task): void => setOpenTaskId(task.id), []);
  const neighbours = useMemo(() => {
    const order = openedFrom.flatMap((taskId) => tasks.find((task) => task.id === taskId && task.archived !== true) ?? []);
    const at = order.findIndex((task) => task.id === openTaskId);
    return at < 0 || order.length < 2 ? undefined : { previous: order[at - 1] ?? null, next: order[at + 1] ?? null };
  }, [openTaskId, openedFrom, tasks]);
  const handleCloseTask = (): void => {
    const isBackToWork = from === 'work' && openTaskId === linkedTaskId && router.canGoBack();
    setOpenTaskId(null);
    if (isBackToWork) router.back();
  };
  const handleOpenCreateTask = useCallback((milestoneId?: string): void => {
    if (!writeCapability.allowed) { setFeedback({ title: 'New task unavailable', message: writeCapability.reason, type: 'warning' }); return; }
    setNewTask({ milestoneId });
  }, [writeCapability]);
  const handleCreateTask = useCallback((): void => handleOpenCreateTask(), [handleOpenCreateTask]);
  const handlePick = useCallback((picked: Task[], kind: TaskPickerKind): void => {
    if (!writeCapability.allowed) { setFeedback({ title: 'Task update unavailable', message: writeCapability.reason, type: 'warning' }); return; }
    setPickTarget({ taskIds: picked.map((task) => task.id), kind });
  }, [writeCapability]);
  const context = useProjectViewContext({ project, tasks, milestones, teamMembers, currentUserId, canWrite, activeTimerTaskId: screen.activeTimer?.taskId ?? null, actions, onOpenTask: handleOpenTask, onCreateTask: handleCreateTask, onPick: handlePick, onShowTasks: handleShowTasks });

  const handleSetView = (next: ProjectViewId): void => { if (next !== view) shownTaskIds.current = []; selection.clear(); setIsAddingMilestone(false); preferences.setView(next); };
  const handleOpenFiltered = (filter: Partial<ProjectTaskFilter>): void => { selection.clear(); preferences.openFiltered({ ...EMPTY_TASK_FILTER, ...filter }); };
  const handleInvite = (): void => {
    if (!inviteCapability.allowed) { setFeedback({ title: 'Invitations unavailable', message: inviteCapability.reason, type: 'warning' }); return; }
    setSheet({ kind: 'invite' });
  };
  const handleAddMilestone = (): void => {
    if (!writeCapability.allowed) { setFeedback({ title: 'Milestones are read-only', message: writeCapability.reason, type: 'warning' }); return; }
    if (view !== 'milestones') handleSetView('milestones');
    setIsAddingMilestone(true);
  };
  const handleChangeStatus = (): void => setSheet({ kind: 'status', target: project.status === 'active' ? 'completed' : project.status === 'draft' ? 'active' : null });

  // A link to a task opens it once, as soon as it is here.
  const openedLinkRef = useRef('');
  useEffect(() => {
    if (!linkedTaskId || !tasksLoaded || openedLinkRef.current === linkedTaskId) return;
    if (tasks.some((task) => task.id === linkedTaskId)) {
      openedLinkRef.current = linkedTaskId;
      setOpenTaskId(linkedTaskId);
    } else if (workspace.tasksReady) {
      openedLinkRef.current = linkedTaskId;
      toast.info('That task is no longer in this project.');
    }
  }, [linkedTaskId, tasks, tasksLoaded, workspace.tasksReady]);

  // A new project arrives with ?invite=1: offer friends to invite, once.
  const hasOfferedInviteRef = useRef(false);
  useEffect(() => {
    if (invite !== '1' || hasOfferedInviteRef.current || !inviteCapability.allowed) return;
    hasOfferedInviteRef.current = true;
    setSheet({ kind: 'invite' });
  }, [invite, inviteCapability.allowed]);

  useEffect(() => { if (workspace.error) setOpenTaskId(null); }, [workspace.error]);

  const progress = projectInsightRules.progress(tasks);
  const status = projectLifecycleRules.label(project.status);
  const changedBy = project.statusChangedBy;
  const views = WORK_VIEWS.filter((entry) => isViewOn(entry.id, modules));

  const renderBody = () => {
    if (!isMember) return <ProjectEmptyState icon={<MailOpen size={40} color={colors.mutedText} />} title="You have not joined this project yet" hint="Accept the invitation in your projects to see its work." actionLabel="Go to my projects" onAction={() => router.replace('/projectManagement')} />;
    if (workspace.error && !isLoaded) return null;
    if (!isLoaded || !preferences.isReady) return <TaskListSkeleton />;
    if (view === 'list' || view === 'board' || view === 'calendar' || view === 'timeline') {
      return <ProjectTaskArea view={view} context={context} preferences={preferences} selection={selection} deliverables={modules.deliverables ? records.deliverables : NO_DELIVERABLES} isRefreshing={screen.isRefreshing} onRefresh={screen.refresh} />;
    }
    return (
      <ProjectRecordArea view={view} context={context} allTasks={tasks} teamMembers={teamMembers} records={records} management={management} canInvite={inviteCapability.allowed} isRefreshing={screen.isRefreshing} isAddingMilestone={isAddingMilestone}
        onRefresh={screen.refresh} onReload={screen.reload} onSetView={handleSetView} onOpenFiltered={handleOpenFiltered} onCreateTaskIn={handleOpenCreateTask} onAddMilestone={handleAddMilestone} onCloseAddMilestone={() => setIsAddingMilestone(false)}
        onInvite={handleInvite} onEditDetails={() => setSheet({ kind: 'details' })} onChangeStatus={handleChangeStatus} onUpgrade={() => setSheet({ kind: 'plan' })} onLeave={() => setSheet({ kind: 'leave' })} />
    );
  };

  return (
    <SafeAreaView /* discipline-exempt safe-area-edges: the screen header applies the top inset */ edges={['left', 'right']} style={[styles.screen, { backgroundColor: colors.canvas }]}>
      <KeyboardSafeView style={styles.screen}>
        <ProjectScreenHeader
          title={project.name}
          subtitle={isLoaded && progress.total > 0 ? `${status} · ${progress.done} of ${progress.total} done` : status}
          onBack={() => router.back()}
          right={isMember ? (
            <View style={styles.actions}>
              <ProjectIconButton accessibilityLabel={`People, ${context.source.members.length}`} onPress={() => handleSetView('people')}><Users size={20} color={colors.icon} /></ProjectIconButton>
              <ProjectIconButton accessibilityLabel="Project menu" accessibilityHint="Details and status" onPress={() => setSheet({ kind: 'menu' })}><MoreHorizontal size={22} color={colors.icon} /></ProjectIconButton>
            </View>
          ) : undefined}
        />
        {isMember ? <ProjectViewBar views={views} value={view} moreLabel={recordViewLabel(view)} onChange={handleSetView} onOpenMore={() => setSheet({ kind: 'more' })} /> : null}
        <ProjectNotices project={project} canManage={projectPermissions.can(project.role, 'project.edit')} statusChangedByName={!changedBy ? '' : changedBy === currentUserId ? 'you' : context.memberById.get(changedBy)?.name ?? 'a former member'}
          timerTask={tasks.find((task) => task.id === screen.activeTimer?.taskId) ?? null} syncError={workspace.error ?? ''} onReactivate={() => setSheet({ kind: 'status', target: 'active' })} onOpenTask={handleOpenTask} onRetrySync={workspace.retry} />
        <View style={styles.screen}>{renderBody()}</View>
      </KeyboardSafeView>

      <ProjectMoreSheet visible={sheet?.kind === 'more'} view={view} modules={modules} onSelect={handleSetView} onClose={() => setSheet(null)} />
      <ProjectSheets sheet={sheet} project={project} teamMembers={teamMembers} management={management} acceptedDeliverableCount={modules.deliverables ? records.deliverables.filter((deliverable) => deliverable.status === 'accepted').length : null} onOpen={setSheet} onReload={screen.reload} onShowPeople={() => { setSheet(null); handleSetView('people'); }} onInvited={() => { void screen.reload(); void records.loadEmailInvitations(); }} />
      <TaskPickerHost target={pickTarget} context={context} teamMembers={teamMembers} onEditStatuses={canEditStatuses ? () => setIsEditingStatuses(true) : undefined} onClose={() => setPickTarget(null)} />
      <StatusEditorSheet visible={isEditingStatuses} project={project} onSaved={() => void screen.reload()} onClose={() => setIsEditingStatuses(false)} />
      {isLoaded ? (
        <CreateTaskSheet visible={newTask !== null} project={project} currentUserId={currentUserId} teamMembers={teamMembers} tasks={tasks} milestones={milestones} taskTemplates={workspace.taskTemplates} initialMilestoneId={newTask?.milestoneId} onClose={() => setNewTask(null)} onCreated={() => void screen.reload()} />
      ) : null}
      <TaskDetailSheet
        task={openTask}
        project={project}
        teamMembers={teamMembers}
        milestones={milestones}
        tasks={tasks}
        currentUserId={currentUserId}
        canWrite={canWrite}
        writeBlockedReason={writeCapability.allowed ? '' : writeCapability.reason}
        activeTimer={screen.activeTimer}
        initialTab={linkedTaskId === openTaskId && (linkedTab === 'activity' || linkedTab === 'comments') ? 'activity' : undefined}
        onClose={handleCloseTask}
        onOpenTask={handleOpenNextTask}
        neighbours={neighbours}
      />
      <CustomModal visible={feedback !== null} type={feedback?.type ?? 'info'} title={feedback?.title ?? ''} message={feedback?.message ?? ''} onClose={() => setFeedback(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ screen: { flex: 1 }, actions: { flexDirection: 'row' } });
