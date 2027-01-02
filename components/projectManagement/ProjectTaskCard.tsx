import { useMemo, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { CalendarDays, CheckCircle2, CheckSquare, Circle, Clock, Link2, ListChecks, MessageCircle, Milestone as MilestoneIcon, Paperclip, Square, UserPlus, Users } from 'lucide-react-native';
import UserAvatar from '@/components/ui/UserAvatar';
import { PROJECT_RIPPLE, type ProjectTone } from '@/components/projectManagement/ProjectUiParts';
import PriorityFlag from '@/components/projectManagement/work/pickers/PriorityFlag';
import StatusMark from '@/components/projectManagement/work/pickers/StatusMark';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import type { TaskGroupBy } from '@/lib/services/ProjectTaskGroupRules';
import { DEFAULT_WORKFLOW, statusOfTask } from '@/lib/types/projectWork';
import type { Task, TeamMember, WorkflowStatus } from '@/lib/types/project';

export type TaskValuePicker = 'status' | 'people' | 'dueDate' | 'priority';
type ProjectTaskCardProps = {
  task: Task;
  /** projectInsightRules.workflowOf(project): shows the project's own status names. Without it, the five standard ones. */
  workflow?: readonly WorkflowStatus[];
  /** What the group or column above already says, so the card does not repeat it. */
  hides?: TaskGroupBy;
  /** Makes the status, people, date and priority on the card open their pickers. Without it they are only shown. */
  onPick?: (task: Task, picker: TaskValuePicker) => void;
  /** Choosing several tasks: a tap selects instead of opening. */
  isSelecting?: boolean;
  isSelected?: boolean;
  onSelect?: (task: Task) => void;
  /** Starts choosing several. */
  onLongPress?: (task: Task) => void;
  today: string;
  /** Everyone in the project by id, to show who is on the task. */
  memberById: ReadonlyMap<string, TeamMember>;
  milestoneName?: string;
  /** Unfinished tasks this one depends on. */
  blockedByCount: number;
  canWrite: boolean;
  isBusy: boolean;
  isTimerRunning: boolean;
  /** List rows get a done circle in front. */
  variant: 'list' | 'board';
  /** The grip that moves the card on the board. */
  dragHandle?: ReactNode;
  onOpen: (task: Task) => void;
  onToggleDone: (task: Task) => void;
};

const PRIORITY_LABEL = { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' } as const;

/** One task in the list or on the board: its title and one line of values. Tap opens it; with onPick each value opens its picker. */
export default function ProjectTaskCard({ task, today, memberById, milestoneName, blockedByCount, canWrite, isBusy, isTimerRunning, variant, onOpen, onToggleDone, workflow = DEFAULT_WORKFLOW, hides, onPick, isSelecting = false, isSelected = false, onSelect, onLongPress, dragHandle }: ProjectTaskCardProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const isDone = task.status === 'done';
  const due = projectInsightRules.dueLabel(task.dueDate, today, isDone);
  const status = statusOfTask(workflow, task);
  const assigneeIds = projectInsightRules.assigneesOf(task);
  const checklistDone = task.subTasks.filter((subTask) => subTask.completed).length;
  const commentCount = task.commentCount ?? task.comments.length;
  const dueTone: ProjectTone = due?.tone === 'danger' ? 'danger' : due?.tone === 'warning' ? 'warning' : 'neutral';
  const dueColor = dueTone === 'danger' ? colors.destructiveText : dueTone === 'warning' ? colors.warningText : colors.mutedText;
  // While several tasks are being chosen the card looks the same, but its values do nothing.
  const canPick = canWrite && onPick !== undefined && !isSelecting;
  const canPickLater = canWrite && onPick !== undefined;
  const press = (picker: TaskValuePicker): (() => void) | undefined => (canPick && onPick ? () => onPick(task, picker) : undefined);
  const handleLongPress = onLongPress ? () => onLongPress(task) : undefined;
  const isDueSaid = hides === 'due' && (!due || (task.dueDate ?? '').slice(0, 10) === today);
  const isPersonSaid = hides === 'person' && !task.assignedToAll && assigneeIds.length <= 1;
  const summary = [
    task.title, status.name, `${PRIORITY_LABEL[task.priority]} priority`, due?.label ?? '',
    blockedByCount > 0 ? `Waiting on ${blockedByCount} ${blockedByCount === 1 ? 'task' : 'tasks'}` : '',
    task.subTasks.length > 0 ? `Checklist ${checklistDone} of ${task.subTasks.length}` : '',
    milestoneName ? `Milestone ${milestoneName}` : '', isTimerRunning ? 'Timer on' : '',
    task.assignedToAll ? 'Assigned to everyone' : assigneeIds.length === 0 ? 'Unassigned' : assigneeIds.map((memberId) => memberById.get(memberId)?.name ?? '').filter(Boolean).join(', '),
  ].filter(Boolean).join('. ');

  return (
    <View style={[styles.card, isDone && !isSelecting && styles.cardDone, isSelected && styles.cardSelected]}>
      {isSelecting ? (
        <View style={styles.toggle} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>{isSelected ? <CheckSquare size={24} color={colors.accentText} /> : <Square size={24} color={colors.mutedText} />}</View>
      ) : variant === 'list' ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={isDone ? `Mark ${task.title} as not done` : `Mark ${task.title} as done`}
          accessibilityState={{ checked: isDone, disabled: !canWrite || isBusy, busy: isBusy }}
          disabled={!canWrite || isBusy}
          onPress={() => onToggleDone(task)}
          android_ripple={{ ...PROJECT_RIPPLE, borderless: true }}
          style={styles.toggle}
        >
          {isBusy ? <ActivityIndicator size="small" color={colors.accent} /> : isDone ? <CheckCircle2 size={24} color={colors.accentText} /> : <Circle size={24} color={canWrite ? colors.mutedText : colors.border} />}
        </Pressable>
      ) : null}
      <Pressable accessibilityRole={isSelecting ? 'checkbox' : 'button'} accessibilityLabel={summary} accessibilityHint={isSelecting ? undefined : 'Opens the task'} accessibilityState={isSelecting ? { checked: isSelected } : undefined} onPress={() => (isSelecting ? onSelect?.(task) : onOpen(task))} onLongPress={handleLongPress} android_ripple={PROJECT_RIPPLE} style={[styles.body, (variant === 'list' || isSelecting) && { paddingLeft: 0 }, Boolean(dragHandle) && { paddingRight: 0 }]}>
        <Text numberOfLines={3} style={[styles.title, isDone && styles.titleDone]}>{task.title}</Text>
        <View style={styles.line}>
          <View style={styles.values}>
            {hides === 'status' ? null : <CardValue label={status.name} accessibilityLabel={`Status: ${status.name}. Change`} icon={<StatusMark status={status} size={16} />} onPress={press('status')} onLongPress={handleLongPress} />}
            {isDueSaid || (!due && !canPickLater) ? null : <CardValue label={due?.label ?? ''} accessibilityLabel={due ? `${due.label}. Change` : 'Set a due date'} icon={<CalendarDays size={16} color={dueColor} />} tone={dueTone} onPress={press('dueDate')} onLongPress={handleLongPress} />}
            {hides === 'priority' ? null : <CardValue label="" accessibilityLabel={`Priority: ${PRIORITY_LABEL[task.priority]}. Change`} icon={<PriorityFlag priority={task.priority} size={16} />} onPress={press('priority')} onLongPress={handleLongPress} />}
            {blockedByCount > 0 ? <CardFact label={`Waiting on ${blockedByCount}`} icon={<Link2 size={14} color={colors.warningText} />} color={colors.warningText} /> : null}
            {isTimerRunning ? <CardFact label="Timer on" icon={<Clock size={14} color={colors.accentText} />} color={colors.accentText} /> : null}
            {milestoneName && hides !== 'milestone' ? <CardFact label={milestoneName} icon={<MilestoneIcon size={14} color={colors.mutedText} />} /> : null}
            {task.subTasks.length > 0 ? <CardFact label={`${checklistDone}/${task.subTasks.length}`} icon={<ListChecks size={14} color={colors.mutedText} />} /> : null}
            {commentCount > 0 ? <CardFact label={String(commentCount)} icon={<MessageCircle size={14} color={colors.mutedText} />} /> : null}
            {task.attachments.length > 0 ? <CardFact label={String(task.attachments.length)} icon={<Paperclip size={14} color={colors.mutedText} />} /> : null}
          </View>
          {isPersonSaid || (assigneeIds.length === 0 && !task.assignedToAll && !canPickLater) ? null : <CardValue label={task.assignedToAll ? 'Everyone' : ''} accessibilityLabel={task.assignedToAll || assigneeIds.length > 0 ? 'Change who it is assigned to' : 'Assign to someone'} icon={task.assignedToAll ? <Users size={16} color={colors.mutedText} /> : assigneeIds.length === 0 ? <UserPlus size={16} color={colors.mutedText} /> : <CardAvatars ids={assigneeIds} memberById={memberById} />} onPress={press('people')} onLongPress={handleLongPress} />}
        </View>
      </Pressable>
      {dragHandle}
    </View>
  );
}

type CardValueProps = { label: string; accessibilityLabel: string; icon: ReactNode; tone?: ProjectTone; onPress?: () => void; onLongPress?: () => void };

/** A value on the card; with onPress it opens its picker. */
function CardValue({ label, accessibilityLabel, icon, tone = 'neutral', onPress, onLongPress }: CardValueProps) {
  const { colors } = useAppTheme();
  const color = tone === 'danger' ? colors.destructiveText : tone === 'warning' ? colors.warningText : colors.secondaryText;
  const content = <>{icon}{label ? <Text numberOfLines={1} style={{ flexShrink: 1, color, fontSize: 13, fontWeight: '600' }}>{label}</Text> : null}</>;
  if (!onPress) return <View style={cardStyles.value}>{content}</View>;
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} onLongPress={onLongPress} android_ripple={PROJECT_RIPPLE} style={[cardStyles.value, cardStyles.pressable]}>{content}</Pressable>;
}

/** Something about the task that is only shown. */
function CardFact({ label, icon, color }: { label: string; icon: ReactNode; color?: string }) {
  const { colors } = useAppTheme();
  return <View style={cardStyles.value}>{icon}<Text numberOfLines={1} style={{ flexShrink: 1, color: color ?? colors.mutedText, fontSize: 13 }}>{label}</Text></View>;
}

function CardAvatars({ ids, memberById }: { ids: readonly string[]; memberById: ReadonlyMap<string, TeamMember> }) {
  const { colors } = useAppTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {ids.slice(0, 3).map((memberId, index) => {
        const member = memberById.get(memberId);
        return <View key={memberId} style={{ marginLeft: index === 0 ? 0 : -8, borderWidth: 2, borderColor: colors.surface, borderRadius: 13 }}><UserAvatar userId={memberId} profileImage={member?.avatar} firstName={member?.name} size={22} /></View>;
      })}
      {ids.length > 3 ? <Text style={{ color: colors.mutedText, fontSize: 12, marginLeft: 4 }}>+{ids.length - 3}</Text> : null}
    </View>
  );
}

const cardStyles = StyleSheet.create({
  value: { minHeight: 32, maxWidth: '100%', flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 6 },
  pressable: { minHeight: 44, minWidth: 40, justifyContent: 'center', borderRadius: 12, overflow: 'hidden' },
});

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'flex-start', borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  cardDone: { opacity: 0.8 },
  cardSelected: { borderColor: colors.accent },
  toggle: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, minWidth: 0, paddingTop: 12, paddingBottom: 4, paddingHorizontal: 12 },
  title: { color: colors.text, fontSize: 15, fontWeight: '700', lineHeight: 20 },
  titleDone: { color: colors.mutedText, textDecorationLine: 'line-through' },
  line: { minHeight: 32, flexDirection: 'row', alignItems: 'flex-start', marginHorizontal: -6 },
  values: { flex: 1, minWidth: 0, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
});
