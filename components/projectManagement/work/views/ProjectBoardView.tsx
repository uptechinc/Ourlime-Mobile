import { useMemo, useRef, useState, type ReactElement } from 'react';
import { StyleSheet, Text, View, type ScrollView } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import ProjectTaskCard from '@/components/projectManagement/ProjectTaskCard';
import { PROJECT_GUTTER, ProjectRefScrollView } from '@/components/projectManagement/ProjectUiParts';
import { priorityColor } from '@/components/projectManagement/projectFormat';
import QuickAddRow from '@/components/projectManagement/work/views/QuickAddRow';
import TaskGroupMark from '@/components/projectManagement/work/views/TaskGroupMark';
import type { ProjectViewContext } from '@/components/projectManagement/work/views/projectViewContext';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { TaskSelection } from '@/lib/hooks/useTaskSelection';
import type { ProjectTaskFilter } from '@/lib/services/ProjectTaskFilterRules';
import { projectTaskGroupRules, type TaskGroup, type TaskGroupBy } from '@/lib/services/ProjectTaskGroupRules';
import type { Task } from '@/lib/types/project';
import { useContentWidth } from '@/lib/hooks/useContentWidth';

type ProjectBoardViewProps = { context: ProjectViewContext; tasks: Task[]; filter: ProjectTaskFilter; groupBy: TaskGroupBy; selection: TaskSelection };
const GAP = 12;
const WIDEST_COLUMN = 340;
/** How much of the next column shows, so it is clear there is one. */
const PEEK = 40;

/** Columns that page sideways, with quick add on top. A card's status opens the Move sheet. */
export default function ProjectBoardView({ context, tasks, filter, groupBy, selection }: ProjectBoardViewProps) {
  const width = useContentWidth();
  const scrollRef = useRef<ScrollView | null>(null);
  // Each column scrolls by itself, so it needs a real height.
  const [height, setHeight] = useState(0);
  const columnWidth = Math.min(WIDEST_COLUMN, width - PROJECT_GUTTER * 2 - PEEK);
  const groups = useMemo(() => projectTaskGroupRules.build(tasks, groupBy, context.source, true), [context.source, groupBy, tasks]);
  return (
    <View style={{ flex: 1 }} onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>
      {height > 0 ? (
        <ProjectRefScrollView scrollRef={scrollRef} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" decelerationRate="fast" snapToInterval={columnWidth + GAP} snapToAlignment="start" contentContainerStyle={{ paddingHorizontal: PROJECT_GUTTER, gap: GAP }}>
          {groups.map((group) => <BoardColumn key={group.key} group={group} width={columnWidth} height={height} context={context} filter={filter} groupBy={groupBy} selection={selection} />)}
        </ProjectRefScrollView>
      ) : null}
    </View>
  );
}

type BoardColumnProps = { group: TaskGroup; width: number; height: number; context: ProjectViewContext; filter: ProjectTaskFilter; groupBy: TaskGroupBy; selection: TaskSelection };

function BoardColumn({ group, width, height, context, filter, groupBy, selection }: BoardColumnProps) {
  const { colors } = useAppTheme();
  const place = group.place ? projectTaskGroupRules.placeFor(group.place, filter, context.source) : null;
  const color = group.mark.kind === 'status' ? group.mark.status.color : group.mark.kind === 'priority' ? priorityColor(group.mark.priority) : colors.border;
  const renderCard = ({ item }: { item: Task }): ReactElement => {
    const canEdit = context.canWrite && context.canEditTask(item);
    return (
      <ProjectTaskCard
        key={item.id}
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
      />
    );
  };
  return (
    <View style={{ width, height }}>
      <View style={[styles.header, { borderTopColor: color }]}>
        <TaskGroupMark mark={group.mark} />
        <Text accessibilityRole="header" accessibilityLabel={`${group.label}, ${group.tasks.length} ${group.tasks.length === 1 ? 'task' : 'tasks'}`} numberOfLines={1} style={[styles.name, { color: colors.text }]}>{group.label}</Text>
        <Text importantForAccessibility="no" style={{ color: colors.mutedText, fontSize: 14, fontWeight: '600' }}>{group.tasks.length}</Text>
      </View>
      {place && context.canWrite && !selection.isSelecting ? <QuickAddRow placeName={group.label} hint={context.assigneeHint(place)} onAdd={(title) => context.onQuickAdd(title, place)} /> : null}
      <View style={{ flex: 1 }}>
        <FlashList
          data={group.tasks}
          keyExtractor={(task) => task.id}
          renderItem={renderCard}
          extraData={[context, selection.selectedIds]}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.cards}
          ItemSeparatorComponent={CardGap}
          ListEmptyComponent={<Text style={{ color: colors.mutedText, fontSize: 14, textAlign: 'center', paddingVertical: 24 }}>No tasks here</Text>}
          maintainVisibleContentPosition={{ disabled: true }}
        />
      </View>
    </View>
  );
}

const CardGap = () => <View style={{ height: 8 }} />;

const styles = StyleSheet.create({
  header: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderTopWidth: 3 },
  name: { flexShrink: 1, fontSize: 15, fontWeight: '800' },
  cards: { paddingTop: 4, paddingBottom: 96 },
});
