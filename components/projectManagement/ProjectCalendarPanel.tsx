import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Milestone as MilestoneIcon } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { PROJECT_ACTION_GREEN, PROJECT_RIPPLE, ProjectSection, ProjectSegmented } from '@/components/projectManagement/ProjectUiParts';
import { toCalendarString } from '@/components/projectManagement/projectFormat';
import StatusMark from '@/components/projectManagement/work/pickers/StatusMark';
import ProjectRangeBar from '@/components/projectManagement/work/views/ProjectRangeBar';
import QuickAddRow from '@/components/projectManagement/work/views/QuickAddRow';
import UndatedTaskList from '@/components/projectManagement/work/views/UndatedTaskList';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectTaskStatusRules } from '@/lib/services/ProjectTaskStatusRules';
import type { Milestone, Task, WorkflowStatus } from '@/lib/types/project';
import { statusOfTask } from '@/lib/types/projectWork';

type ProjectCalendarPanelProps = {
  tasks: Task[];
  milestones: Milestone[];
  /** The project's own statuses. */
  workflow: readonly WorkflowStatus[];
  onOpenTask: (task: Task) => void;
  canEditTask: (task: Task) => boolean;
  /** Opens the due date picker for a task without a date. */
  onSetDate: (task: Task) => void;
  /** Adds a task due on this day ('YYYY-MM-DD'). Left out when nothing can be added. */
  onAddTask?: (title: string, dueDate: string, order?: number) => Promise<boolean>;
  /** Who a task added here is given to, in words. */
  assigneeHint?: string;
};

type DayItems = { tasks: Task[]; milestones: Milestone[] };

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const DAY = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

type CalendarSpan = 'month' | 'week';
type DayCell = { key: string; day: number; inMonth: boolean };

/** The weeks that show this month, Monday to Sunday, with local day keys (YYYY-MM-DD). */
function monthWeeks(year: number, month: number): DayCell[][] {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const count = Math.ceil((offset + new Date(year, month + 1, 0).getDate()) / 7);
  return Array.from({ length: count }, (_, week) => Array.from({ length: 7 }, (_day, index): DayCell => {
    const date = new Date(year, month, 1 - offset + week * 7 + index);
    return { key: toCalendarString(date), day: date.getDate(), inMonth: date.getMonth() === month };
  }));
}

/** The one week, Monday to Sunday, that holds this day. */
function weekOf(day: string): DayCell[][] {
  const first = new Date(`${day}T12:00:00`);
  first.setDate(first.getDate() - ((first.getDay() + 6) % 7));
  return [Array.from({ length: 7 }, (_, index): DayCell => {
    const date = new Date(first.getFullYear(), first.getMonth(), first.getDate() + index);
    return { key: toCalendarString(date), day: date.getDate(), inMonth: true };
  })];
}

/**
 * A month or a week of task due dates and milestones. Tap a day to list what is due and to add a task on it; tap a task to open
 * it. Open tasks without a date wait below, each with a date to pick. Archived tasks are left out; cancelled ones are shown struck through.
 */
export default function ProjectCalendarPanel({ tasks, milestones, workflow, onOpenTask, canEditTask, onSetDate, onAddTask, assigneeHint = '' }: ProjectCalendarPanelProps) {
  const { colors } = useAppTheme();
  const today = toCalendarString(new Date());
  const [cursor, setCursor] = useState(() => { const now = new Date(); return { year: now.getFullYear(), month: now.getMonth() }; });
  const [selected, setSelected] = useState(today);
  const [span, setSpan] = useState<CalendarSpan>('month');

  const byDay = useMemo(() => {
    const map = new Map<string, DayItems>();
    const entry = (key: string): DayItems => { let items = map.get(key); if (!items) { items = { tasks: [], milestones: [] }; map.set(key, items); } return items; };
    for (const task of tasks) if (task.archived !== true && task.dueDate) entry(task.dueDate.slice(0, 10)).tasks.push(task);
    for (const milestone of milestones) if (milestone.dueDate) entry(milestone.dueDate.slice(0, 10)).milestones.push(milestone);
    return map;
  }, [milestones, tasks]);

  const undated = useMemo(() => tasks.filter((task) => task.archived !== true && !task.dueDate && projectInsightRules.isOpen(task)), [tasks]);
  const weeks = useMemo(() => (span === 'week' ? weekOf(selected) : monthWeeks(cursor.year, cursor.month)), [cursor, selected, span]);
  const showDay = (day: string): void => {
    setSelected(day);
    setCursor({ year: Number(day.slice(0, 4)), month: Number(day.slice(5, 7)) - 1 });
  };
  const move = (step: 1 | -1): void => {
    if (span === 'week') { showDay(projectInsightRules.addDays(selected, step * 7)); return; }
    setCursor((current) => {
      const date = new Date(current.year, current.month + step, 1);
      return { year: date.getFullYear(), month: date.getMonth() };
    });
  };
  const rangeLabel = span === 'week' ? `${projectInsightRules.shortDate(weeks[0][0].key)} to ${projectInsightRules.shortDate(weeks[0][6].key)}` : MONTH.format(new Date(cursor.year, cursor.month, 1));
  const selectedItems = byDay.get(selected) ?? { tasks: [], milestones: [] };
  const selectedDate = new Date(`${selected}T12:00:00`);

  return (
    <View style={{ gap: 12 }}>
      <ProjectSection>
        <ProjectSegmented accessibilityLabel="Calendar view" value={span} onChange={(next) => { setSpan(next); showDay(selected); }} options={[{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }]} />
        <ProjectRangeBar label={rangeLabel} stepName={span === 'week' ? 'One week' : 'One month'} onBack={() => move(-1)} onToday={() => showDay(today)} onNext={() => move(1)} />
        <View style={{ flexDirection: 'row' }}>
          {WEEKDAYS.map((weekday) => <Text key={weekday} style={{ flex: 1, textAlign: 'center', color: colors.mutedText, fontSize: 12, fontWeight: '700' }}>{weekday}</Text>)}
        </View>
        {/* One row for each week: seven cells of a wrapping row can round up and leave six. */}
        {weeks.map((week) => <View key={week[0].key} style={{ flexDirection: 'row' }}>
          {week.map((cell) => {
            const items = byDay.get(cell.key);
            const taskCount = items?.tasks.length ?? 0;
            const hasMilestone = (items?.milestones.length ?? 0) > 0;
            const overdue = cell.key < today && (items?.tasks.some((task) => !projectTaskStatusRules.closed(task.status)) ?? false);
            const isSelected = cell.key === selected;
            const isToday = cell.key === today;
            const label = `${DAY.format(new Date(`${cell.key}T12:00:00`))}${taskCount ? `, ${taskCount} task${taskCount === 1 ? '' : 's'} due` : ''}${overdue ? ', overdue' : ''}${hasMilestone ? ', milestone' : ''}`;
            return (
              <Pressable key={`${cell.key}:${isSelected ? 'on' : 'off'}`} onPress={() => setSelected(cell.key)} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: isSelected }}
                style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 10, backgroundColor: isSelected ? PROJECT_ACTION_GREEN : 'transparent' }}>
                <Text style={{ fontSize: 13, fontWeight: isToday ? '900' : '600', color: isSelected ? '#ffffff' : cell.inMonth ? colors.text : colors.mutedText, textDecorationLine: isToday && !isSelected ? 'underline' : 'none' }}>{cell.day}</Text>
                <View style={{ flexDirection: 'row', gap: 2, height: 6 }}>
                  {taskCount > 0 ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: isSelected ? '#ffffff' : overdue ? colors.destructive : colors.accentText }} /> : null}
                  {hasMilestone ? <View style={{ width: 6, height: 6, transform: [{ rotate: '45deg' }], backgroundColor: isSelected ? '#ffffff' : '#b45309' }} /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>)}
        <View style={{ gap: 4, paddingTop: 4 }}>
          <Text style={{ color: colors.secondaryText, fontSize: 13, fontWeight: '800' }}>{DAY.format(selectedDate)}</Text>
          {selectedItems.tasks.length === 0 && selectedItems.milestones.length === 0 ? <Text style={{ color: colors.mutedText, fontSize: 13 }}>Nothing due this day.</Text> : null}
          {selectedItems.milestones.map((milestone) => (
            <View key={milestone.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 }}>
              <MilestoneIcon size={16} color="#b45309" />
              <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: 14, fontWeight: '700' }}>{milestone.name}</Text>
              <Text style={{ color: colors.mutedText, fontSize: 12 }}>{milestone.completed ? 'Reached' : 'Milestone'}</Text>
            </View>
          ))}
          {selectedItems.tasks.map((task) => {
            const cancelled = task.status === 'cancelled';
            const status = statusOfTask(workflow, task);
            return (
              <Pressable key={task.id} onPress={() => onOpenTask(task)} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityLabel={`${task.title}, ${status.name}. Open the task`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
                <StatusMark status={status} size={18} />
                <Text numberOfLines={1} style={{ flex: 1, color: cancelled ? colors.mutedText : colors.text, fontSize: 14, fontWeight: '600', textDecorationLine: cancelled ? 'line-through' : 'none' }}>{task.title}</Text>
                <Text style={{ color: colors.mutedText, fontSize: 12 }}>{status.name}</Text>
              </Pressable>
            );
          })}
          {onAddTask ? <QuickAddRow key={selected} placeName={DAY.format(selectedDate)} hint={assigneeHint} onAdd={(title, order) => onAddTask(title, selected, order)} /> : null}
        </View>
      </ProjectSection>
      <UndatedTaskList tasks={undated} canEditTask={canEditTask} onOpenTask={onOpenTask} onSetDate={onSetDate} />
    </View>
  );
}
