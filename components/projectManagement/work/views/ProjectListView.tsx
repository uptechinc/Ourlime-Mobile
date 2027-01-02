import { useEffect, useMemo, useRef, type ReactElement, type ReactNode } from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { ChevronDown, ChevronRight, ListTodo } from 'lucide-react-native';
import { PROJECT_GUTTER, PROJECT_RIPPLE, ProjectEmptyState } from '@/components/projectManagement/ProjectUiParts';
import QuickAddRow from '@/components/projectManagement/work/views/QuickAddRow';
import TaskGroupMark from '@/components/projectManagement/work/views/TaskGroupMark';
import TaskListRow from '@/components/projectManagement/work/views/TaskListRow';
import type { ProjectViewContext } from '@/components/projectManagement/work/views/projectViewContext';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { TaskSelection } from '@/lib/hooks/useTaskSelection';
import { EMPTY_TASK_FILTER, projectTaskFilterRules, type ProjectTaskFilter } from '@/lib/services/ProjectTaskFilterRules';
import { projectTaskGroupRules, type TaskGroup, type TaskGroupBy } from '@/lib/services/ProjectTaskGroupRules';
import type { TaskSortBy } from '@/lib/services/ProjectTaskOrderRules';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import type { Task } from '@/lib/types/project';
import CopyrightFooter from '@/components/ui/CopyrightFooter';

type Foldable = Pick<TaskGroup, 'key' | 'isFinished'>;
type ProjectListViewProps = {
  context: ProjectViewContext;
  /** The tasks that match the filter. */
  tasks: Task[];
  filter: ProjectTaskFilter;
  onChangeFilter: (filter: ProjectTaskFilter) => void;
  groupBy: TaskGroupBy;
  sortBy: TaskSortBy;
  isFolded: (group: Foldable) => boolean;
  onToggleFolded: (group: Foldable) => void;
  selection: TaskSelection;
  isRefreshing: boolean;
  onRefresh: () => void;
  /** Under the last group (archived tasks). */
  footer?: ReactNode;
};
type Row =
  | { kind: 'header'; key: string; group: TaskGroup; isFolded: boolean }
  | { kind: 'task'; key: string; task: Task }
  /** Folds the finished tasks of a person, a priority or a milestone. */
  | { kind: 'finished'; key: string; fold: Foldable; count: number; isFolded: boolean }
  | { kind: 'add'; key: string; group: TaskGroup };

/** The project's tasks in groups that fold, each ending with a quick add row. */
export default function ProjectListView({ context, tasks, filter, onChangeFilter, groupBy, sortBy, isFolded, onToggleFolded, selection, isRefreshing, onRefresh, footer }: ProjectListViewProps) {
  const { colors } = useAppTheme();
  const { source, canWrite } = context;
  const listRef = useRef<FlashListRef<Row> | null>(null);
  // Other groups: start at the first one, not somewhere in the middle.
  useEffect(() => { listRef.current?.scrollToOffset({ offset: 0, animated: false }); }, [groupBy, sortBy]);
  const isFiltered = projectTaskFilterRules.isFiltered(filter);
  // What a search finds is never behind a folded group.
  const isSearching = filter.search.trim() !== '';
  const groups = useMemo(() => projectTaskGroupRules.build(tasks, groupBy, source, false, sortBy), [groupBy, sortBy, source, tasks]);
  const canAdd = canWrite && !selection.isSelecting;
  // While filtering, only groups with a match are worth showing; a brand new project shows its statuses to add to.
  const shown = groups.filter((group) => group.tasks.length > 0 || !isFiltered);
  const rows = shown.flatMap((group): Row[] => {
    const folded = !isSearching && isFolded(group);
    const toRow = (task: Task): Row => ({ kind: 'task', key: `${group.key}:${task.id}`, task });
    const finished = projectTaskGroupRules.isMixed(groupBy) ? group.tasks.filter((task) => !projectInsightRules.isOpen(task)) : [];
    const fold: Foldable = { key: `${group.key}:finished`, isFinished: true };
    const isFinishedFolded = !isSearching && isFolded(fold);
    return [
      { kind: 'header', key: `header:${group.key}`, group, isFolded: folded },
      ...(folded ? [] : (finished.length ? group.tasks.filter((task) => projectInsightRules.isOpen(task)) : group.tasks).map(toRow)),
      ...(!folded && canAdd && group.place ? [{ kind: 'add' as const, key: `add:${group.key}`, group }] : []),
      ...(!folded && finished.length ? [{ kind: 'finished' as const, key: `finished:${group.key}`, fold, count: finished.length, isFolded: isFinishedFolded }, ...(isFinishedFolded ? [] : finished.map(toRow))] : []),
    ];
  });

  const shownKey = JSON.stringify([...new Set(rows.flatMap((row) => (row.kind === 'task' ? [row.task.id] : [])))]);
  const { onShowTasks } = context;
  useEffect(() => onShowTasks(JSON.parse(shownKey) as string[]), [onShowTasks, shownKey]);

  const renderRow = ({ item }: { item: Row }): ReactElement => {
    if (item.kind === 'task') return <TaskListRow key={item.key} task={item.task} context={context} groupBy={groupBy} isSelecting={selection.isSelecting} isSelected={selection.selectedIds.has(item.task.id)} onSelect={selection.toggle} />;
    if (item.kind === 'header') return <GroupHeader group={item.group} isFolded={item.isFolded} onPress={() => { if (!isSearching) onToggleFolded(item.group); }} />;
    if (item.kind === 'finished') {
      return (
        <Pressable accessibilityRole="button" accessibilityLabel={`${item.count} finished`} accessibilityState={{ expanded: !item.isFolded }} onPress={() => { if (!isSearching) onToggleFolded(item.fold); }} android_ripple={PROJECT_RIPPLE} style={styles.finished}>
          {item.isFolded ? <ChevronRight size={16} color={colors.mutedText} /> : <ChevronDown size={16} color={colors.mutedText} />}
          <Text style={{ color: colors.mutedText, fontSize: 14, fontWeight: '600' }}>{item.count} finished</Text>
        </Pressable>
      );
    }
    const place = projectTaskGroupRules.placeFor(item.group.place ?? {}, filter, source);
    return (
      <View key={item.key} style={styles.add}>
        <QuickAddRow placeName={item.group.label} hint={context.assigneeHint(place)} onAdd={(title, order) => context.onQuickAdd(title, order === undefined ? place : { ...place, order })} />
      </View>
    );
  };
  const empty = isFiltered ? (
    <ProjectEmptyState icon={<ListTodo size={36} color={colors.mutedText} />} title="No tasks match" hint="Try other words or fewer filters." actionLabel="Clear search and filters" onAction={() => onChangeFilter(EMPTY_TASK_FILTER)} />
  ) : (
    <ProjectEmptyState icon={<ListTodo size={36} color={colors.mutedText} />} title="No tasks yet" hint={canWrite ? 'Break the work into steps someone can pick up.' : 'Tasks show here as soon as someone adds them.'} actionLabel={canWrite ? 'Add a task' : undefined} onAction={context.onCreateTask} />
  );
  return (
    <FlashList
      ref={listRef}
      data={rows}
      keyExtractor={(row) => row.key}
      getItemType={(row) => row.kind}
      renderItem={renderRow}
      extraData={[context, selection.selectedIds, filter]}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.content}
      ListHeaderComponent={!isFiltered && canWrite && tasks.length === 0 && rows.length > 0 ? <Text style={[styles.intro, { color: colors.mutedText }]}>No tasks yet. Add the first one below.</Text> : null}
      ListEmptyComponent={empty}
      ListFooterComponent={<>{footer ? <View style={styles.footer}>{footer}</View> : null}<CopyrightFooter /></>}
      // A row that was just added must not make the list jump while someone types.
      maintainVisibleContentPosition={{ disabled: true }}
      refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
    />
  );
}

type GroupHeaderProps = { group: TaskGroup; isFolded: boolean; onPress: () => void };

function GroupHeader({ group, isFolded, onPress }: GroupHeaderProps) {
  const { colors } = useAppTheme();
  const count = group.tasks.length;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${group.label}, ${count} ${count === 1 ? 'task' : 'tasks'}`} accessibilityState={{ expanded: !isFolded }} onPress={onPress} android_ripple={PROJECT_RIPPLE} style={styles.header}>
      {isFolded ? <ChevronRight size={18} color={colors.mutedText} /> : <ChevronDown size={18} color={colors.mutedText} />}
      <TaskGroupMark mark={group.mark} />
      <Text numberOfLines={1} style={[styles.name, { color: colors.text }]}>{group.label}</Text>
      <Text style={{ color: colors.mutedText, fontSize: 14, fontWeight: '600' }}>{count}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { paddingTop: 4, paddingBottom: 96 },
  intro: { paddingHorizontal: PROJECT_GUTTER, paddingVertical: 8, fontSize: 14 },
  header: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: PROJECT_GUTTER },
  name: { flexShrink: 1, fontSize: 15, fontWeight: '800' },
  finished: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: PROJECT_GUTTER + 12 },
  add: { paddingHorizontal: PROJECT_GUTTER, paddingBottom: 12 },
  footer: { paddingHorizontal: PROJECT_GUTTER, paddingTop: 16 },
});
