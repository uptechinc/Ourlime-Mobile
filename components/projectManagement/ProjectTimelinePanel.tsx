import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AlertTriangle, Milestone as MilestoneIcon, Package } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import ProjectAgendaPanel from '@/components/projectManagement/ProjectAgendaPanel';
import { PROJECT_CARD, PROJECT_RIPPLE, ProjectButton, ProjectChip, ProjectPill, ProjectSegmented } from '@/components/projectManagement/ProjectUiParts';
import ProjectRangeBar from '@/components/projectManagement/work/views/ProjectRangeBar';
import TaskDateTable, { type TaskDateKind } from '@/components/projectManagement/work/views/TaskDateTable';
import UndatedTaskList from '@/components/projectManagement/work/views/UndatedTaskList';
import { projectTimelineRules, TIMELINE_ZOOMS, type TimelineZoom } from '@/lib/services/ProjectTimelineRules';
import { formatCalendarDate, parseCalendarString, toCalendarString } from '@/components/projectManagement/projectFormat';
import { projectScheduleRules, type ScheduleReason, type TaskPlan } from '@/lib/services/ProjectScheduleRules';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { DEFAULT_WORKFLOW, statusOfTask } from '@/lib/types/projectWork';
import type { Milestone, ProjectDeliverable, Task, WorkflowStatus } from '@/lib/types/project';

type ProjectTimelinePanelProps = {
  tasks: Task[];
  matchingTasks?: Task[];
  milestones: Milestone[];
  /** Deliverable due dates, shown when the deliverables module is on. */
  deliverables?: ProjectDeliverable[];
  workflow?: readonly WorkflowStatus[];
  onSelectTask: (task: Task) => void;
  canEditTask: (task: Task) => boolean;
  /** Opens the date picker. */
  onPickDate: (task: Task, kind: TaskDateKind) => void;
};

const NAME_WIDTH = 120;
const ROW_HEIGHT = 44;
const DAY_MS = 24 * 60 * 60 * 1000;

const MARKER_SIZE = 18;
const MONTH_NAMES = new Intl.DateTimeFormat(undefined, { month: 'short', year: '2-digit' });
const tickMonth = (key: string): string => MONTH_NAMES.format(new Date(`${key}T12:00:00`));

const dayStart = (date: Date): Date => { const copy = new Date(date); copy.setHours(0, 0, 0, 0); return copy; };

/** One reason in words, using task names (never an ID). */
export function scheduleReasonText(reason: ScheduleReason, titleOf: (taskId: string) => string): string {
  const names = (ids: string[]): string => ids.map(titleOf).join(', ');
  if (reason.kind === 'undated') return 'No dates yet, so it is not placed on the timeline.';
  if (reason.kind === 'waiting') return `Waits on ${names(reason.taskIds)}.`;
  if (reason.kind === 'unknown_dependency_date') return `${names(reason.taskIds)} has no due date, so when this can start is unknown.`;
  if (reason.kind === 'missing_dependency') return `${reason.taskIds.length === 1 ? 'A task it waited on was' : `${reason.taskIds.length} tasks it waited on were`} archived or deleted.`;
  if (reason.kind === 'conflict') return `Planned to start before ${titleOf(reason.taskId)} is due (${formatCalendarDate(reason.date)}).`;
  if (reason.kind === 'overdue') return `Past its due date (${formatCalendarDate(reason.date)}).`;
  return 'On the critical chain: if this slips, the latest finish moves too.';
}

export default function ProjectTimelinePanel(props: ProjectTimelinePanelProps) {
  const { tasks, matchingTasks, milestones, deliverables = [], workflow = DEFAULT_WORKFLOW, onSelectTask, canEditTask, onPickDate } = props;
  const [view, setView] = useState<'timeline' | 'agenda' | 'table'>('timeline');
  // By start, then due; tasks without any date last.
  const listed = useMemo(() => (matchingTasks ?? tasks).filter((task) => task.archived !== true && (matchingTasks !== undefined || projectInsightRules.isOpen(task)))
    .sort((first, second) => (first.startDate || first.dueDate || '9999').localeCompare(second.startDate || second.dueDate || '9999') || first.title.localeCompare(second.title)), [matchingTasks, tasks]);
  const openMarkers = useMemo(() => [
    ...milestones.filter((milestone) => milestone.dueDate && !milestone.completed).map((milestone) => ({ id: `m_${milestone.id}`, label: milestone.name, date: milestone.dueDate, kindName: 'Milestone' })),
    ...deliverables.filter((deliverable) => deliverable.dueDate && deliverable.status !== 'accepted').map((deliverable) => ({ id: `d_${deliverable.id}`, label: deliverable.title, date: deliverable.dueDate, kindName: 'Deliverable' })),
  ].sort((first, second) => first.date.localeCompare(second.date)), [deliverables, milestones]);
  return (
    <View style={{ gap: 12 }}>
      <ProjectSegmented accessibilityLabel="Project schedule view" value={view} onChange={setView} options={[
        { value: 'timeline', label: 'Timeline' }, { value: 'agenda', label: 'Agenda' }, { value: 'table', label: 'Dates' },
      ]} />
      {view === 'agenda' ? <ProjectAgendaPanel tasks={matchingTasks ?? tasks} milestones={milestones} deliverables={deliverables} onSelectTask={onSelectTask} /> : null}
      {view === 'table' ? <TaskDateTable tasks={listed} markers={openMarkers} workflow={workflow} today={toCalendarString(new Date())} canEditTask={canEditTask} onOpenTask={onSelectTask} onPickDate={onPickDate} /> : null}
      {view === 'timeline' ? <ProjectTimelineChart {...props} /> : null}
    </View>
  );
}

type ProjectTimelineChartProps = ProjectTimelinePanelProps;

/**
 * Tasks, milestones and deliverable due dates over six weeks, twelve weeks or a year. The names stay put while the days scroll. Built from the same task data as the
 * list (website ProjectTimelineView). Dates are what people planned, not a forecast: undated tasks are listed apart,
 * and each row says why a task waits, conflicts or sits on the critical chain.
 */
function ProjectTimelineChart({ tasks, matchingTasks, milestones, deliverables = [], workflow = DEFAULT_WORKFLOW, onSelectTask, canEditTask, onPickDate }: ProjectTimelineChartProps) {
  const { colors } = useAppTheme();
  const [zoom, setZoom] = useState<TimelineZoom>('day');
  const { days: dayCount, dayWidth, step, stepName } = TIMELINE_ZOOMS[zoom];
  const [offsetDays, setOffsetDays] = useState(0);
  const [isShowingFinished, setIsShowingFinished] = useState(false);
  const today = toCalendarString(new Date());

  const plan = useMemo(() => projectScheduleRules.plan(
    tasks.map((task) => ({ id: task.id, status: task.status, startDate: task.startDate || null, dueDate: task.dueDate || null, dependencies: task.dependencies ?? [], archived: task.archived === true })),
    milestones.map((milestone) => ({ id: milestone.id, dueDate: milestone.dueDate || null, completed: milestone.completed })),
    today,
  ), [milestones, tasks, today]);
  const titleOf = useMemo(() => {
    const titles = new Map(tasks.map((task) => [task.id, task.title]));
    return (taskId: string): string => `"${titles.get(taskId) ?? 'a removed task'}"`;
  }, [tasks]);

  const firstDay = projectTimelineRules.firstDay(zoom, today, offsetDays);
  const startDate = useMemo(() => dayStart(parseCalendarString(firstDay) ?? new Date()), [firstDay]);
  const ticks = useMemo(() => projectTimelineRules.ticks(zoom, firstDay), [firstDay, zoom]);
  const dayIndex = (value: string | null): number | null => { const date = value ? parseCalendarString(value) : null; return date ? Math.round((dayStart(date).getTime() - startDate.getTime()) / DAY_MS) : null; };
  const todayIndex = dayIndex(today) ?? -1;
  const gridWidth = dayCount * dayWidth;

  const isInWeeks = (from: string | null, to: string | null): boolean => { const first = dayIndex(from); const last = dayIndex(to); return first !== null && last !== null && last >= 0 && first < dayCount; };
  const allMatching = matchingTasks ?? tasks;
  const finishedCount = allMatching.filter((task) => !projectInsightRules.isOpen(task)).length;
  const visibleTasks = isShowingFinished ? allMatching : allMatching.filter((task) => projectInsightRules.isOpen(task));
  const dated = visibleTasks.filter((task) => plan.tasks[task.id]?.start).sort((first, second) => (plan.tasks[first.id].start ?? '').localeCompare(plan.tasks[second.id].start ?? ''));
  const placed = dated.filter((task) => isInWeeks(plan.tasks[task.id].start, plan.tasks[task.id].end));
  // Only tasks with something to say: their dates are already on the grid.
  const noted = dated.filter((task) => plan.tasks[task.id].reasons.some((reason) => reason.kind !== 'undated'));
  const undated = visibleTasks.filter((task) => plan.tasks[task.id] && !plan.tasks[task.id].start);
  const allMarkers = [
    ...milestones.filter((milestone) => milestone.dueDate).map((milestone) => ({ id: `m_${milestone.id}`, label: milestone.name, date: milestone.dueDate, kind: 'milestone' as const, done: milestone.completed })),
    ...deliverables.filter((deliverable) => deliverable.dueDate).map((deliverable) => ({ id: `d_${deliverable.id}`, label: deliverable.title, date: deliverable.dueDate, kind: 'deliverable' as const, done: deliverable.status === 'accepted' })),
  ].sort((first, second) => first.date.localeCompare(second.date));
  const markers = allMarkers.filter((marker) => (isShowingFinished || !marker.done) && isInWeeks(marker.date, marker.date));
  const outside = dated.length - placed.length + allMarkers.filter((marker) => (isShowingFinished || !marker.done) && !isInWeeks(marker.date, marker.date)).length;
  const conflicts = Object.values(plan.tasks).filter((entry) => entry.conflict).length;

  const rowLabel = (task: Task, entry: TaskPlan): string => {
    const dates = entry.start === entry.end ? formatCalendarDate(entry.start) : `${formatCalendarDate(entry.start)} to ${formatCalendarDate(entry.end)}`;
    const reasons = entry.reasons.filter((reason) => reason.kind !== 'undated').map((reason) => scheduleReasonText(reason, titleOf)).join(' ');
    return `${task.title}. ${statusOfTask(workflow, task).name}. ${dates}. ${reasons} Opens the task.`;
  };

  const line = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border };
  const nameCell = { height: ROW_HEIGHT, justifyContent: 'center' as const, paddingHorizontal: 8, overflow: 'hidden' as const };
  const listCard = { borderRadius: PROJECT_CARD.borderRadius, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' as const };
  const listTitle = { paddingHorizontal: 16, paddingTop: 12, color: colors.text, fontSize: 16, fontWeight: '800' as const };
  const nameText = { color: colors.text, fontSize: 13, fontWeight: '600' as const };

  return (
    <View style={{ gap: 12 }}>
      <View accessibilityLabel="Zoom" style={{ flexDirection: 'row', gap: 8 }}>
        <ProjectChip label="Days" isSelected={zoom === 'day'} onPress={() => setZoom('day')} />
        <ProjectChip label="Weeks" isSelected={zoom === 'week'} onPress={() => setZoom('week')} />
        <ProjectChip label="Months" isSelected={zoom === 'month'} onPress={() => setZoom('month')} />
      </View>
      <ProjectRangeBar stepName={stepName} label={`${projectInsightRules.shortDate(firstDay)} to ${projectInsightRules.shortDate(projectInsightRules.addDays(firstDay, dayCount - 1))}`} onBack={() => setOffsetDays((value) => value - step)} onToday={() => setOffsetDays(0)} onNext={() => setOffsetDays((value) => value + step)} />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {plan.latestFinish ? <ProjectPill label={`Latest planned finish ${formatCalendarDate(plan.latestFinish)}`} tone="info" /> : null}
        {plan.criticalChain.length > 0 ? <ProjectPill label={`Critical chain: ${plan.criticalChain.length} ${plan.criticalChain.length === 1 ? 'task' : 'tasks'}`} tone="warning" /> : null}
        {conflicts > 0 ? <ProjectPill label={`${conflicts} date ${conflicts === 1 ? 'conflict' : 'conflicts'}`} tone="danger" /> : null}
      </View>

      {placed.length === 0 && markers.length === 0 ? (
        <Text style={{ color: colors.mutedText, fontSize: 14, lineHeight: 20 }}>{outside > 0 ? 'Nothing is planned in the time shown.' : matchingTasks ? 'No matching task has dates.' : 'No open task has dates yet. Add a start or due date to a task to place it here.'}</Text>
      ) : (
        <View style={{ flexDirection: 'row', borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' }}>
          <View style={{ width: NAME_WIDTH, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.border }}>
            <View style={{ height: ROW_HEIGHT }} />
            {markers.map((marker) => (
              <View key={marker.id} accessible accessibilityLabel={`${marker.kind === 'milestone' ? 'Milestone' : 'Deliverable'} ${marker.label}, due ${formatCalendarDate(marker.date)}${marker.done ? ', done' : ''}`} style={[nameCell, line]}>
                <Text numberOfLines={1} style={nameText}>{marker.label}</Text>
              </View>
            ))}
            {placed.map((task) => (
              <Pressable key={task.id} onPress={() => onSelectTask(task)} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityLabel={rowLabel(task, plan.tasks[task.id])} style={[nameCell, line]}>
                <Text numberOfLines={1} style={nameText}>{task.title}</Text>
              </Pressable>
            ))}
          </View>
          {/* The names say it all to a screen reader; the days repeat them as a picture. */}
          <ScrollView horizontal showsHorizontalScrollIndicator importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            <View style={{ width: gridWidth }}>
              <View style={{ height: ROW_HEIGHT, flexDirection: 'row' }}>
                {zoom !== 'day' ? ticks.map((tick) => (
                  <View key={tick.key} style={{ width: tick.days * dayWidth, justifyContent: 'center', paddingLeft: 4, borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.border, overflow: 'hidden' }}>
                    <Text maxFontSizeMultiplier={1.1} numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: colors.text }}>{zoom === 'month' ? tickMonth(tick.key) : projectInsightRules.shortDate(tick.key)}</Text>
                  </View>
                )) : ticks.map(({ key, index }) => ({ day: parseCalendarString(key) ?? startDate, index })).map(({ day, index }) => (
                  <View key={index} style={{ width: dayWidth, alignItems: 'center', justifyContent: 'center', backgroundColor: index === todayIndex ? colors.successSurface : undefined }}>
                    <Text maxFontSizeMultiplier={1.1} numberOfLines={1} style={{ fontSize: 12, color: colors.mutedText }}>{day.getDate() === 1 || index === 0 ? day.toLocaleDateString(undefined, { month: 'short' }) : day.toLocaleDateString(undefined, { weekday: 'narrow' })}</Text>
                    <Text maxFontSizeMultiplier={1.1} style={{ fontSize: 13, fontWeight: index === todayIndex ? '800' : '600', color: index === todayIndex ? colors.successText : colors.text }}>{day.getDate()}</Text>
                  </View>
                ))}
              </View>
              {todayIndex >= 0 && todayIndex < dayCount ? <View style={{ position: 'absolute', top: ROW_HEIGHT, bottom: 0, left: todayIndex * dayWidth, width: dayWidth, backgroundColor: colors.successSurface, opacity: 0.5 }} /> : null}
              {markers.map((marker) => {
                const Icon = marker.kind === 'milestone' ? MilestoneIcon : Package;
                return (
                  <View key={marker.id} style={[{ height: ROW_HEIGHT, justifyContent: 'center' }, line]}>
                    <View style={{ marginLeft: Math.min(gridWidth - MARKER_SIZE, Math.max(0, ((dayIndex(marker.date) ?? 0) + 0.5) * dayWidth - MARKER_SIZE / 2)), width: MARKER_SIZE, alignItems: 'center', opacity: marker.done ? 0.5 : 1 }}><Icon size={MARKER_SIZE} color={colors.accentText} /></View>
                  </View>
                );
              })}
              {placed.map((task) => {
                const entry = plan.tasks[task.id];
                const start = dayIndex(entry.start) ?? 0;
                const end = dayIndex(entry.end) ?? start;
                const visibleStart = Math.max(0, start);
                const visibleEnd = Math.min(dayCount - 1, end);
                return (
                  <Pressable key={task.id} accessible={false} onPress={() => onSelectTask(task)} android_ripple={PROJECT_RIPPLE} style={[{ height: ROW_HEIGHT, justifyContent: 'center' }, line]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginLeft: visibleStart * dayWidth }}>
                      <View style={{ width: Math.max(6, (visibleEnd - visibleStart + 1) * dayWidth), height: 20, borderRadius: 6, backgroundColor: statusOfTask(workflow, task).color, borderWidth: entry.critical ? 2 : 0, borderColor: colors.warningText, opacity: projectInsightRules.isOpen(task) ? 1 : 0.5 }} />
                      {entry.conflict ? <AlertTriangle size={14} color={colors.destructiveText} /> : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </View>
      )}
      {outside > 0 ? <Text style={{ color: colors.mutedText, fontSize: 13 }}>{outside} more {outside === 1 ? 'is' : 'are'} before or after the time shown.</Text> : null}
      {finishedCount > 0 ? <ProjectButton variant="secondary" isCompact label={isShowingFinished ? 'Hide finished tasks' : `Show ${finishedCount} finished ${finishedCount === 1 ? 'task' : 'tasks'}`} onPress={() => setIsShowingFinished(!isShowingFinished)} /> : null}

      {noted.length > 0 ? (
        <View style={listCard}>
          <Text accessibilityRole="header" style={listTitle}>Worth a look</Text>
          {noted.map((task, index) => {
            const entry = plan.tasks[task.id];
            const notes = entry.reasons.filter((reason) => reason.kind !== 'undated');
            return (
              <Pressable key={task.id} onPress={() => onSelectTask(task)} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityLabel={rowLabel(task, entry)} style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 4, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: colors.border, overflow: 'hidden' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  {entry.conflict ? <AlertTriangle size={14} color={colors.destructive} /> : null}
                  <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: 14, fontWeight: '800' }}>{task.title}</Text>
                  <Text style={{ color: colors.mutedText, fontSize: 12 }}>{statusOfTask(workflow, task).name}</Text>
                </View>
                <Text style={{ color: colors.secondaryText, fontSize: 12 }}>{entry.start === entry.end ? formatCalendarDate(entry.start) : `${formatCalendarDate(entry.start)} to ${formatCalendarDate(entry.end)}`}</Text>
                {notes.map((reason) => <Text key={reason.kind} style={{ color: reason.kind === 'conflict' || reason.kind === 'overdue' ? colors.destructiveText : colors.mutedText, fontSize: 12, lineHeight: 17 }}>{scheduleReasonText(reason, titleOf)}</Text>)}
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <UndatedTaskList tasks={undated} canEditTask={canEditTask} onOpenTask={onSelectTask} onSetDate={(task) => onPickDate(task, 'dueDate')}
        noteOf={(task) => { const waiting = plan.tasks[task.id].reasons.find((reason) => reason.kind === 'waiting'); return waiting ? scheduleReasonText(waiting, titleOf) : ''; }} />
    </View>
  );
}
