import { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import ProjectArchivedTasks from '@/components/projectManagement/ProjectArchivedTasks';
import ProjectCalendarPanel from '@/components/projectManagement/ProjectCalendarPanel';
import ProjectTimelinePanel from '@/components/projectManagement/ProjectTimelinePanel';
import { PROJECT_GUTTER } from '@/components/projectManagement/ProjectUiParts';
import ProjectBoardView from '@/components/projectManagement/work/views/ProjectBoardView';
import NewTaskButton from '@/components/projectManagement/work/views/NewTaskButton';
import ProjectListView from '@/components/projectManagement/work/views/ProjectListView';
import ProjectTaskToolbar from '@/components/projectManagement/work/views/ProjectTaskToolbar';
import SelectionBar from '@/components/projectManagement/work/views/SelectionBar';
import type { ProjectViewContext } from '@/components/projectManagement/work/views/projectViewContext';
import CustomModal from '@/components/ui/CustomModal';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import type { ProjectViewState } from '@/lib/hooks/useProjectViewPreferences';
import type { TaskSelection } from '@/lib/hooks/useTaskSelection';
import { projectPermissions } from '@/lib/services/ProjectPermissionMatrix';
import { projectTaskFilterRules } from '@/lib/services/ProjectTaskFilterRules';
import { projectTaskGroupRules } from '@/lib/services/ProjectTaskGroupRules';
import { projectViewPreferenceService } from '@/lib/services/ProjectViewPreferenceService';
import type { ProjectDeliverable } from '@/lib/types/project';
import { toast } from 'sonner-native';

type ProjectTaskAreaProps = {
  view: 'list' | 'board' | 'calendar' | 'timeline';
  context: ProjectViewContext;
  preferences: ProjectViewState;
  selection: TaskSelection;
  /** Shown on the timeline when that module is on. */
  deliverables: ProjectDeliverable[];
  isRefreshing: boolean;
  onRefresh: () => void;
};

/** The four ways to look at the tasks, with one search, one filter and one selection for all of them. */
export default function ProjectTaskArea({ view, context, preferences, selection, deliverables, isRefreshing, onRefresh }: ProjectTaskAreaProps) {
  const { filter, groupBy, setFilter, setGroupBy } = preferences;
  const { source, actions, project } = context;
  const [isArchiving, setIsArchiving] = useState(false);
  const hasGroups = view === 'list' || view === 'board';
  const matching = useMemo(() => projectTaskFilterRules.apply(context.tasks, filter, source), [context.tasks, filter, source]);
  const editable = matching.filter((task) => context.canEditTask(task));
  const dayPlace = projectTaskGroupRules.placeFor({}, filter, source);

  const handleArchive = async (): Promise<void> => {
    const tasks = selection.selected;
    setIsArchiving(false);
    selection.clear();
    const results = await actions.bulkArchive(tasks);
    const count = results?.filter((result) => result.ok).length ?? 0;
    if (count > 0) toast.success(`${count} ${count === 1 ? 'task' : 'tasks'} archived`);
  };
  return (
    <View style={{ flex: 1 }}>
      <ProjectTaskToolbar context={context} filter={filter} onChangeFilter={setFilter} groupBy={hasGroups ? groupBy : undefined} onChangeGroupBy={hasGroups ? setGroupBy : undefined} />
      {view === 'list' ? (
        <ProjectListView context={context} tasks={matching} filter={filter} onChangeFilter={setFilter} groupBy={groupBy} isFolded={(group) => projectViewPreferenceService.isFolded(preferences, group)} onToggleFolded={preferences.toggleFolded} selection={selection} isRefreshing={isRefreshing} onRefresh={onRefresh}
          footer={<ProjectArchivedTasks projectId={project.id} canRestore={context.canWrite} />} />
      ) : null}
      {view === 'board' ? <ProjectBoardView context={context} tasks={matching} filter={filter} groupBy={groupBy} selection={selection} /> : null}
      {view === 'calendar' || view === 'timeline' ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.scroll}>
          {view === 'calendar'
            ? <ProjectCalendarPanel tasks={matching} milestones={context.milestones} workflow={source.workflow} onOpenTask={context.onOpenTask} assigneeHint={context.assigneeHint(dayPlace)} onAddTask={context.canWrite ? (title, dueDate) => context.onQuickAdd(title, { ...dayPlace, dueDate }) : undefined} />
            : <ProjectTimelinePanel tasks={context.tasks} matchingTasks={projectTaskFilterRules.isFiltered(filter) ? matching : undefined} milestones={context.milestones} deliverables={deliverables} workflow={source.workflow} onSelectTask={context.onOpenTask} />}
          <CopyrightFooter />
        </ScrollView>
      ) : null}
      {context.canWrite && !selection.isSelecting ? <NewTaskButton onPress={context.onCreateTask} /> : null}
      {selection.isSelecting && hasGroups ? (
        <SelectionBar count={selection.selected.length} total={editable.length} canArchive={projectPermissions.can(project.role, 'task.delete')} onPick={(kind) => context.onPick(selection.selected, kind)} onArchive={() => setIsArchiving(true)} onSelectAll={() => selection.selectAll(editable)} onClear={selection.clear} />
      ) : null}
      <CustomModal visible={isArchiving} type="warning" title={`Archive ${selection.selected.length} ${selection.selected.length === 1 ? 'task' : 'tasks'}?`} message="They leave every view. You can restore them at the end of the list." confirmText="Archive" cancelText="Cancel" onConfirm={() => void handleArchive()} onCancel={() => setIsArchiving(false)} onClose={() => setIsArchiving(false)} />
    </View>
  );
}

const styles = StyleSheet.create({ scroll: { paddingHorizontal: PROJECT_GUTTER, paddingTop: 4, paddingBottom: 96 } });
