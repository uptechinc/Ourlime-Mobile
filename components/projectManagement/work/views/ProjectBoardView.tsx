import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { Animated, StyleSheet, Text, View, type ScrollView } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import ProjectTaskCard from '@/components/projectManagement/ProjectTaskCard';
import { PROJECT_CARD, PROJECT_GUTTER, ProjectRefScrollView } from '@/components/projectManagement/ProjectUiParts';
import { priorityColor } from '@/components/projectManagement/projectFormat';
import BoardDragHandle from '@/components/projectManagement/work/views/BoardDragHandle';
import QuickAddRow from '@/components/projectManagement/work/views/QuickAddRow';
import TaskGroupMark from '@/components/projectManagement/work/views/TaskGroupMark';
import type { ProjectViewContext } from '@/components/projectManagement/work/views/projectViewContext';
import { showUndoToast } from '@/components/ui/UndoToast';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useBoardDrag, type BoardTarget } from '@/lib/hooks/useBoardDrag';
import type { TaskSelection } from '@/lib/hooks/useTaskSelection';
import { projectBoardRules } from '@/lib/services/ProjectBoardRules';
import { projectBulkUndoRules } from '@/lib/services/ProjectBulkUndoRules';
import type { ProjectTaskFilter } from '@/lib/services/ProjectTaskFilterRules';
import { projectTaskGroupRules, type TaskGroup, type TaskGroupBy } from '@/lib/services/ProjectTaskGroupRules';
import type { Task } from '@/lib/types/project';
import { useContentWidth } from '@/lib/hooks/useContentWidth';

type ProjectBoardViewProps = { context: ProjectViewContext; tasks: Task[]; filter: ProjectTaskFilter; groupBy: TaskGroupBy; selection: TaskSelection };
const GAP = 12;
const WIDEST_COLUMN = 340;
/** How much of the next column shows, so it is clear there is one. */
const PEEK = 40;
const GHOST_SCALE = 0.85;

/** Columns that page sideways, with quick add on top. Drag a card by its grip, or use its status to move it. Cards keep the order they are dragged into. */
export default function ProjectBoardView({ context, tasks, filter, groupBy, selection }: ProjectBoardViewProps) {
  const width = useContentWidth();
  const scrollRef = useRef<ScrollView | null>(null);
  // Each column scrolls by itself, so it needs a real height.
  const [height, setHeight] = useState(0);
  const columnWidth = Math.min(WIDEST_COLUMN, width - PROJECT_GUTTER * 2 - PEEK);
  const groups = useMemo(() => projectTaskGroupRules.build(tasks, groupBy, context.source, true, 'manual'), [context.source, groupBy, tasks]);
  const { onShowTasks } = context;
  useEffect(() => onShowTasks([...new Set(groups.flatMap((group) => group.tasks.map((task) => task.id)))]), [groups, onShowTasks]);
  const boardRef = useRef<View>(null);
  const { colors } = useAppTheme();

  const handleDrop = async (task: Task, from: TaskGroup, to: TaskGroup, index: number): Promise<void> => {
    const updates = projectBoardRules.drop(task, from, to, index);
    if (!updates) return;
    const previous = projectBulkUndoRules.before(task, updates);
    const isSaved = await context.actions.update(task, updates);
    if (isSaved && from.key !== to.key) showUndoToast(`Moved to ${to.label}`, () => void context.actions.update(task, previous));
  };
  const drag = useBoardDrag({
    boardRef, scrollRef, groups, columnWidth, gap: GAP, gutter: PROJECT_GUTTER, boardWidth: width,
    canDrop: (task, from, to) => projectBoardRules.move(task, from, to) !== null,
    onDrop: (task, from, to, index) => void handleDrop(task, from, to, index),
  });
  return (
    <View ref={boardRef} collapsable={false} style={{ flex: 1 }} onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
      {height > 0 ? (
        <ProjectRefScrollView scrollRef={scrollRef} horizontal scrollEventThrottle={16} onScroll={(event) => drag.handleScrollX(event.nativeEvent.contentOffset.x)} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" decelerationRate="fast" snapToInterval={columnWidth + GAP} snapToAlignment="start" contentContainerStyle={{ paddingHorizontal: PROJECT_GUTTER, gap: GAP }}>
          {groups.map((group) => <BoardColumn key={group.key} group={group} width={columnWidth} height={height} context={context} filter={filter} groupBy={groupBy} selection={selection} drag={drag} heldId={drag.held?.task.id ?? ''} target={drag.held?.target?.key === group.key ? drag.held.target : null} onDrop={handleDrop} />)}
        </ProjectRefScrollView>
      ) : null}
      {drag.held ? (
        <Animated.View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
          style={[styles.ghost, { width: columnWidth * GHOST_SCALE, marginLeft: -columnWidth * GHOST_SCALE + 20, borderColor: colors.accent, backgroundColor: colors.surface, transform: [{ translateX: drag.ghost.x }, { translateY: drag.ghost.y }] }]}>
          <Text numberOfLines={2} style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{drag.held.task.title}</Text>
        </Animated.View>
      ) : null}
    </View>
  );
}

type BoardColumnProps = { group: TaskGroup; width: number; height: number; context: ProjectViewContext; filter: ProjectTaskFilter; groupBy: TaskGroupBy; selection: TaskSelection;
  drag: ReturnType<typeof useBoardDrag>;
  /** The card being dragged, from any column. */
  heldId: string;
  /** Where it would land, when that is in this column. */
  target: BoardTarget | null;
  onDrop: (task: Task, from: TaskGroup, to: TaskGroup, index: number) => Promise<void>;
};

function BoardColumn({ group, width, height, context, filter, groupBy, selection, drag, heldId, target, onDrop }: BoardColumnProps) {
  const { colors } = useAppTheme();
  const place = group.place ? projectTaskGroupRules.placeFor(group.place, filter, context.source) : null;
  const color = group.mark.kind === 'status' ? group.mark.status.color : group.mark.kind === 'priority' ? priorityColor(group.mark.priority) : colors.border;
  const renderCard = ({ item, index }: { item: Task; index: number }): ReactElement => {
    const canEdit = context.canWrite && context.canEditTask(item);
    const step = (by: 1 | -1): void => void onDrop(item, group, group, index + by);
    return (
      <View style={{ opacity: item.id === heldId ? 0.4 : 1 }}>
        <ProjectTaskCard
          task={item}
          workflow={context.source.workflow}
          hides={groupBy}
          onPick={canEdit ? (task, kind) => context.onPick([task], kind) : undefined}
          isSelecting={selection.isSelecting}
          isSelected={selection.selectedIds.has(item.id)}
          onSelect={canEdit ? selection.toggle : undefined}
          onLongPress={canEdit ? selection.toggle : undefined}
          today={context.source.today}
          memberById={context.memberById}
          milestoneName={context.milestoneNameOf(item.milestoneId)}
          blockedByCount={context.blockedByCountOf(item)}
          canWrite={canEdit}
          isBusy={false}
          isTimerRunning={context.activeTimerTaskId === item.id}
          variant="board"
          onOpen={context.onOpenTask}
          onToggleDone={context.onToggleDone}
          dragHandle={canEdit && !selection.isSelecting ? <BoardDragHandle task={item} groupKey={group.key} drag={drag.handlers} onMoveUp={index > 0 ? () => step(-1) : undefined} onMoveDown={index < group.tasks.length - 1 ? () => step(1) : undefined} /> : undefined}
        />
      </View>
    );
  };
  return (
    <View style={{ width, height }}>
      <View style={[styles.header, { borderTopColor: color }]}>
        <TaskGroupMark mark={group.mark} />
        <Text accessibilityRole="header" accessibilityLabel={`${group.label}, ${group.tasks.length} ${group.tasks.length === 1 ? 'task' : 'tasks'}`} numberOfLines={1} style={[styles.name, { color: colors.text }]}>{group.label}</Text>
        <Text importantForAccessibility="no" style={{ color: colors.mutedText, fontSize: 14, fontWeight: '600' }}>{group.tasks.length}</Text>
      </View>
      {place && context.canWrite && !selection.isSelecting ? <QuickAddRow placeName={group.label} hint={context.assigneeHint(place)} onAdd={(title, order) => context.onQuickAdd(title, order === undefined ? place : { ...place, order })} /> : null}
      <View ref={(view) => drag.registerView(group.key, view)} collapsable={false} style={[styles.list, target !== null && { backgroundColor: colors.successSurface }]}>
        <FlashList
          ref={(list) => drag.registerList(group.key, list)}
          data={group.tasks}
          keyExtractor={(task) => task.id}
          renderItem={renderCard}
          extraData={[context, selection.selectedIds, heldId]}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.cards}
          ItemSeparatorComponent={CardGap}
          ListEmptyComponent={<Text style={{ color: colors.mutedText, fontSize: 14, textAlign: 'center', paddingVertical: 24 }}>No tasks here</Text>}
          maintainVisibleContentPosition={{ disabled: true }}
        />
        {target ? <View pointerEvents="none" style={[styles.line, { top: target.lineY, backgroundColor: colors.accent }]} /> : null}
      </View>
    </View>
  );
}

const CardGap = () => <View style={{ height: 8 }} />;

const styles = StyleSheet.create({
  header: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderTopWidth: 3 },
  name: { flexShrink: 1, fontSize: 15, fontWeight: '800' },
  list: { flex: 1, borderRadius: 12, overflow: 'hidden' },
  line: { position: 'absolute', left: 0, right: 0, height: 4, borderRadius: 2 },
  ghost: { position: 'absolute', left: 0, top: -24, minHeight: 48, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: PROJECT_CARD.borderRadius, borderWidth: 2, elevation: 8 },
  cards: { paddingTop: 4, paddingBottom: 96 },
});
