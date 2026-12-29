import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { CalendarDays, Check, RotateCcw } from 'lucide-react-native';
import ProjectTaskCard, { type TaskValuePicker } from '@/components/projectManagement/ProjectTaskCard';
import { PROJECT_ACTION_GREEN, PROJECT_GUTTER } from '@/components/projectManagement/ProjectUiParts';
import SwipeRow, { RESCHEDULE_BLUE } from '@/components/projectManagement/work/SwipeRow';
import type { ProjectViewContext } from '@/components/projectManagement/work/views/projectViewContext';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import type { TaskGroupBy } from '@/lib/services/ProjectTaskGroupRules';
import type { Task } from '@/lib/types/project';

type TaskListRowProps = {
  task: Task;
  context: ProjectViewContext;
  /** What the group above already says about the task. */
  groupBy: TaskGroupBy;
  isSelecting: boolean;
  isSelected: boolean;
  onSelect: (task: Task) => void;
};

/** A task in the list. Swipe right to finish it, left to change its date; both are also on the card and in the bar for chosen tasks. */
export default memo(function TaskListRow({ task, context, groupBy, isSelecting, isSelected, onSelect }: TaskListRowProps) {
  const canEdit = context.canWrite && context.canEditTask(task);
  const isOpen = projectInsightRules.isOpen(task);
  return (
    <View style={styles.row}>
      <SwipeRow
        isEnabled={canEdit && !isSelecting}
        onRight={{ label: isOpen ? 'Finish' : 'Reopen', color: PROJECT_ACTION_GREEN, icon: isOpen ? <Check size={20} color="#ffffff" /> : <RotateCcw size={20} color="#ffffff" />, onSwipe: () => context.onToggleDone(task) }}
        onLeft={{ label: 'Date', color: RESCHEDULE_BLUE, icon: <CalendarDays size={20} color="#ffffff" />, onSwipe: () => context.onPick([task], 'dueDate') }}
      >
        <ProjectTaskCard
          task={task}
          workflow={context.source.workflow}
          hides={groupBy}
          onPick={canEdit ? (picked: Task, kind: TaskValuePicker) => context.onPick([picked], kind) : undefined}
          isSelecting={isSelecting}
          isSelected={isSelected}
          onSelect={canEdit ? onSelect : undefined}
          onLongPress={canEdit ? onSelect : undefined}
          today={context.source.today}
          memberById={context.memberById}
          milestoneName={context.milestoneNameOf(task.milestoneId)}
          blockedByCount={context.blockedByCountOf(task)}
          canWrite={canEdit}
          isBusy={false}
          isTimerRunning={context.activeTimerTaskId === task.id}
          variant="list"
          onOpen={context.onOpenTask}
          onToggleDone={context.onToggleDone}
        />
      </SwipeRow>
    </View>
  );
});

const styles = StyleSheet.create({
  row: { paddingHorizontal: PROJECT_GUTTER, paddingBottom: 8 },
});
