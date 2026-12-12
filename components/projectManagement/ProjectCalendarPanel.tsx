import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { CalendarDays, ChevronLeft, ChevronRight, Flag } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { PROJECT_RIPPLE, ProjectIconButton, ProjectSection } from '@/components/projectManagement/ProjectUiParts';
import { STATUS_LABELS, statusColor, toCalendarString } from '@/components/projectManagement/projectFormat';
import { projectTaskStatusRules } from '@/lib/services/ProjectTaskStatusRules';
import type { Milestone, Task } from '@/lib/types/project';

type ProjectCalendarPanelProps = {
  tasks: Task[];
  milestones: Milestone[];
  onOpenTask: (task: Task) => void;
};

type DayItems = { tasks: Task[]; milestones: Milestone[] };

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
const DAY = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long' });

/** Day keys (YYYY-MM-DD, local) for the six-week grid that shows this month, weeks starting on Monday. */
function monthGrid(year: number, month: number): { key: string; day: number; inMonth: boolean }[] {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(year, month, 1 - offset + index);
    return { key: toCalendarString(date), day: date.getDate(), inMonth: date.getMonth() === month };
  });
}

/**
 * Wave 3 calendar: a month grid of task due dates and milestones. Tap a day to list what is due; tap a task to open it.
 * Archived tasks are left out; cancelled ones are shown struck through.
 */
export default function ProjectCalendarPanel({ tasks, milestones, onOpenTask }: ProjectCalendarPanelProps) {
  const { colors } = useAppTheme();
  const today = toCalendarString(new Date());
  const [cursor, setCursor] = useState(() => { const now = new Date(); return { year: now.getFullYear(), month: now.getMonth() }; });
  const [selected, setSelected] = useState(today);

  const byDay = useMemo(() => {
    const map = new Map<string, DayItems>();
    const entry = (key: string): DayItems => { let items = map.get(key); if (!items) { items = { tasks: [], milestones: [] }; map.set(key, items); } return items; };
    for (const task of tasks) if (task.archived !== true && task.dueDate) entry(task.dueDate.slice(0, 10)).tasks.push(task);
    for (const milestone of milestones) if (milestone.dueDate) entry(milestone.dueDate.slice(0, 10)).milestones.push(milestone);
    return map;
  }, [milestones, tasks]);

  const cells = useMemo(() => monthGrid(cursor.year, cursor.month), [cursor]);
  const move = (step: number): void => setCursor((current) => {
    const date = new Date(current.year, current.month + step, 1);
    return { year: date.getFullYear(), month: date.getMonth() };
  });
  const selectedItems = byDay.get(selected) ?? { tasks: [], milestones: [] };
  const selectedDate = new Date(`${selected}T12:00:00`);

  return (
    <ProjectSection title="Calendar" icon={<CalendarDays size={18} color={colors.accentText} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <ProjectIconButton accessibilityLabel="Previous month" onPress={() => move(-1)} size={44}><ChevronLeft size={20} color={colors.icon} /></ProjectIconButton>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 15, fontWeight: '800' }}>{MONTH.format(new Date(cursor.year, cursor.month, 1))}</Text>
        <ProjectIconButton accessibilityLabel="Next month" onPress={() => move(1)} size={44}><ChevronRight size={20} color={colors.icon} /></ProjectIconButton>
      </View>
      <View style={{ flexDirection: 'row' }}>
        {WEEKDAYS.map((weekday) => <Text key={weekday} style={{ flex: 1, textAlign: 'center', color: colors.mutedText, fontSize: 11, fontWeight: '700' }}>{weekday}</Text>)}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {cells.map((cell) => {
          const items = byDay.get(cell.key);
          const taskCount = items?.tasks.length ?? 0;
          const hasMilestone = (items?.milestones.length ?? 0) > 0;
          const overdue = cell.key < today && (items?.tasks.some((task) => !projectTaskStatusRules.closed(task.status)) ?? false);
          const isSelected = cell.key === selected;
          const isToday = cell.key === today;
          const label = `${DAY.format(new Date(`${cell.key}T12:00:00`))}${taskCount ? `, ${taskCount} task${taskCount === 1 ? '' : 's'} due` : ''}${hasMilestone ? ', milestone' : ''}`;
          return (
            <Pressable key={cell.key} onPress={() => setSelected(cell.key)} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: isSelected }}
              style={{ width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', gap: 2, borderRadius: 10, backgroundColor: isSelected ? colors.accent : 'transparent' }}>
              <Text style={{ fontSize: 13, fontWeight: isToday ? '900' : '600', color: isSelected ? '#ffffff' : cell.inMonth ? colors.text : colors.mutedText, textDecorationLine: isToday && !isSelected ? 'underline' : 'none' }}>{cell.day}</Text>
              <View style={{ flexDirection: 'row', gap: 2, height: 6 }}>
                {taskCount > 0 ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: isSelected ? '#ffffff' : overdue ? colors.destructive : colors.accentText }} /> : null}
                {hasMilestone ? <View style={{ width: 6, height: 6, transform: [{ rotate: '45deg' }], backgroundColor: isSelected ? '#ffffff' : '#b45309' }} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={{ gap: 6, paddingTop: 4 }}>
        <Text style={{ color: colors.secondaryText, fontSize: 13, fontWeight: '800' }}>{DAY.format(selectedDate)}</Text>
        {selectedItems.tasks.length === 0 && selectedItems.milestones.length === 0 ? <Text style={{ color: colors.mutedText, fontSize: 13 }}>Nothing due this day.</Text> : null}
        {selectedItems.milestones.map((milestone) => (
          <View key={milestone.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 }}>
            <Flag size={16} color="#b45309" />
            <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: 14, fontWeight: '700' }}>{milestone.name}</Text>
            <Text style={{ color: colors.mutedText, fontSize: 12 }}>{milestone.completed ? 'Reached' : 'Milestone'}</Text>
          </View>
        ))}
        {selectedItems.tasks.map((task) => {
          const cancelled = task.status === 'cancelled';
          return (
            <Pressable key={task.id} onPress={() => onOpenTask(task)} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityLabel={`${task.title}, ${STATUS_LABELS[task.status]}. Open the task`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: statusColor(task.status) }} />
              <Text numberOfLines={1} style={{ flex: 1, color: cancelled ? colors.mutedText : colors.text, fontSize: 14, fontWeight: '600', textDecorationLine: cancelled ? 'line-through' : 'none' }}>{task.title}</Text>
              <Text style={{ color: colors.mutedText, fontSize: 12 }}>{STATUS_LABELS[task.status]}</Text>
            </Pressable>
          );
        })}
      </View>
    </ProjectSection>
  );
}
