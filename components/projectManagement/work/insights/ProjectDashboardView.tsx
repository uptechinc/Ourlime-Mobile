import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AlertTriangle, BarChart3, CheckCircle2, UserRound } from 'lucide-react-native';
import { PROJECT_RIPPLE, ProjectButton, ProjectEmptyState } from '@/components/projectManagement/ProjectUiParts';
import PriorityFlag from '@/components/projectManagement/work/pickers/PriorityFlag';
import StatusMark from '@/components/projectManagement/work/pickers/StatusMark';
import { CountRow, DashboardCard, ON_TIME_FILL, OVERDUE_FILL, taskWord, type OpenFiltered } from '@/components/projectManagement/work/insights/dashboardParts';
import FinishedWeeksChart from '@/components/projectManagement/work/insights/FinishedWeeksChart';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectDashboardRules, type DashboardCount } from '@/lib/services/ProjectDashboardRules';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import type { Milestone, Task, TeamMember, WorkflowStatus } from '@/lib/types/project';

type ProjectDashboardViewProps = {
  tasks: Task[];
  milestones: Milestone[];
  /** Accepted members. */
  members: readonly TeamMember[];
  /** Invited people as well, so their tasks carry a name. */
  people: readonly TeamMember[];
  workflow: readonly WorkflowStatus[];
  currentUserId: string;
  today: string;
  /** Opens the list on the tasks a number counts. */
  onOpenFiltered: OpenFiltered;
};
const ROWS_SHOWN = 8;

/** The project in numbers. Every number opens the tasks it counts. */
export default function ProjectDashboardView({ tasks, milestones, members, people: everyone, workflow, currentUserId, today, onOpenFiltered }: ProjectDashboardViewProps) {
  const { colors } = useAppTheme();
  const [isShowingEveryone, setIsShowingEveryone] = useState(false);
  const data = useMemo(() => projectDashboardRules.build({ tasks, milestones, workflow, memberIds: members.map((member) => member.id), today }), [members, milestones, tasks, today, workflow]);
  const statuses = data.statuses.filter((entry) => entry.count > 0);
  const most = (counts: number[]): number => Math.max(1, ...counts);
  if (statuses.length === 0 && milestones.length === 0) return <ProjectEmptyState icon={<BarChart3 size={36} color={colors.mutedText} />} title="Nothing to count yet" hint="Numbers and charts show here once the project has tasks." />;

  const people = isShowingEveryone ? data.people : data.people.slice(0, ROWS_SHOWN);
  const mostWork = most(data.people.map((person) => person.total));
  const hasFinished = data.weeks.some((week) => week.count > 0);
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.tiles}>
        <Tile label="Open" value={data.open} onOpenFiltered={onOpenFiltered} />
        <Tile label="Overdue" value={data.overdue} isAlert={data.overdue.count > 0} onOpenFiltered={onOpenFiltered} />
        <Tile label="Due in 7 days" value={data.dueThisWeek} onOpenFiltered={onOpenFiltered} />
        <Tile label="Finished this week" value={data.finishedThisWeek} onOpenFiltered={onOpenFiltered} />
      </View>

      {statuses.length > 0 ? <DashboardCard title="Tasks by status">
        {statuses.map(({ status, count, filter }) => (
          <CountRow key={status.id} icon={<StatusMark status={status} size={18} />} name={status.name} parts={[{ count, fill: status.color }]} largest={most(statuses.map((entry) => entry.count))} accessibilityLabel={`${status.name}: ${taskWord(count)}`} onPress={() => onOpenFiltered(filter)} />
        ))}
      </DashboardCard> : null}

      {data.people.length > 0 ? <DashboardCard title="Open tasks by person">
        <View style={styles.legend} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <LegendKey label="On time" fill={ON_TIME_FILL} /><LegendKey label="Overdue" fill={OVERDUE_FILL} />
        </View>
        {people.map(({ userId, total, onTime, overdue }) => {
          const member = everyone.find((entry) => entry.id === userId);
          const name = !userId ? 'Unassigned' : userId === currentUserId ? 'Me' : member?.name ?? 'Former member';
          return (
            <CountRow key={userId || 'nobody'} name={name} largest={mostWork} detail={overdue.count > 0 ? `${overdue.count} overdue` : undefined}
              icon={member ? <UserAvatar userId={member.id} profileImage={member.avatar} firstName={member.name} size={24} /> : <UserRound size={18} color={colors.mutedText} />}
              parts={[{ count: onTime.count, fill: ON_TIME_FILL }, { count: overdue.count, fill: OVERDUE_FILL }]}
              accessibilityLabel={`${name}: ${taskWord(total)} open, ${overdue.count} overdue`} onPress={() => onOpenFiltered({ people: [userId || 'unassigned'], state: 'open' })} />
          );
        })}
        {data.people.length > ROWS_SHOWN ? <ProjectButton variant="secondary" isCompact label={isShowingEveryone ? 'Show fewer' : `Show all ${data.people.length}`} onPress={() => setIsShowingEveryone(!isShowingEveryone)} /> : null}
      </DashboardCard> : null}

      <DashboardCard title="Finished each week" note={data.finishedWithoutDay > 0 ? `${taskWord(data.finishedWithoutDay)} finished earlier, before finish days were kept, ${data.finishedWithoutDay === 1 ? 'is' : 'are'} not in the chart.` : undefined}>
        {hasFinished ? <FinishedWeeksChart weeks={data.weeks} onOpenFiltered={onOpenFiltered} /> : <Text style={[styles.none, { color: colors.mutedText }]}>Nothing was finished in the last 8 weeks.</Text>}
      </DashboardCard>

      {data.open.count > 0 ? <DashboardCard title="Open tasks by priority">
        {data.priorities.map(({ priority, label, count, filter }) => (
          <CountRow key={priority} icon={<PriorityFlag priority={priority} size={18} />} name={label} parts={[{ count, fill: ON_TIME_FILL }]} largest={most(data.priorities.map((entry) => entry.count))} accessibilityLabel={`${label} priority: ${taskWord(count)} open`} onPress={() => onOpenFiltered(filter)} />
        ))}
      </DashboardCard> : null}

      {data.milestones.length > 0 ? <DashboardCard title="Milestones">
        {data.milestones.map((entry) => <MilestoneRow key={entry.milestone.id} {...entry} today={today} onPress={() => onOpenFiltered(entry.filter)} />)}
      </DashboardCard> : null}
    </View>
  );
}

type TileProps = { label: string; value: DashboardCount; isAlert?: boolean; onOpenFiltered: OpenFiltered };

function Tile({ label, value, isAlert = false, onOpenFiltered }: TileProps) {
  const { colors } = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${taskWord(value.count)}. See the tasks`} onPress={() => onOpenFiltered(value.filter)} android_ripple={PROJECT_RIPPLE} style={[styles.tile, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <View style={styles.tileLabel}>
        {isAlert ? <AlertTriangle size={14} color={colors.destructiveText} /> : null}
        <Text numberOfLines={1} style={{ flexShrink: 1, color: colors.secondaryText, fontSize: 13, fontWeight: '600' }}>{label}</Text>
      </View>
      <Text style={{ color: isAlert ? colors.destructiveText : colors.text, fontSize: 28, fontWeight: '800' }}>{value.count}</Text>
    </Pressable>
  );
}

function LegendKey({ label, fill }: { label: string; fill: string }) {
  const { colors } = useAppTheme();
  return <View style={styles.legendKey}><View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: fill }} /><Text style={{ color: colors.secondaryText, fontSize: 12 }}>{label}</Text></View>;
}

type MilestoneRowProps = { milestone: Milestone; done: number; total: number; percent: number; today: string; onPress: () => void };

function MilestoneRow({ milestone, done, total, percent, today, onPress }: MilestoneRowProps) {
  const { colors } = useAppTheme();
  const due = projectInsightRules.dueLabel(milestone.dueDate, today, milestone.completed);
  const count = total > 0 ? `${done} of ${total}` : 'No tasks';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${milestone.name}: ${total > 0 ? `${done} of ${total} tasks done` : 'no tasks yet'}. ${milestone.completed ? 'Reached' : due?.label ?? 'No date'}. See the tasks`} accessibilityState={{ disabled: total === 0 }} disabled={total === 0} onPress={onPress} android_ripple={PROJECT_RIPPLE} style={styles.milestone}>
      <View style={styles.milestoneLine}>
        {milestone.completed ? <CheckCircle2 size={16} color={colors.accentText} /> : null}
        <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: 14, fontWeight: '600' }}>{milestone.name}</Text>
        <Text style={{ color: colors.text, fontSize: 14, fontWeight: '700' }}>{count}</Text>
      </View>
      <View style={{ height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.control }}><View style={{ width: `${percent}%`, height: 8, backgroundColor: ON_TIME_FILL }} /></View>
      <Text style={{ color: due?.tone === 'danger' && !milestone.completed ? colors.destructiveText : colors.mutedText, fontSize: 12 }}>{milestone.completed ? 'Reached' : due?.label ?? 'No date'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexGrow: 1, flexBasis: '45%', minHeight: 80, padding: 12, gap: 4, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  tileLabel: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legend: { flexDirection: 'row', gap: 16 },
  legendKey: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  none: { fontSize: 14, paddingVertical: 12 },
  milestone: { minHeight: 56, justifyContent: 'center', gap: 4, paddingVertical: 8, borderRadius: 8, overflow: 'hidden' },
  milestoneLine: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
