import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AlertTriangle, UserRound } from 'lucide-react-native';
import ProjectActionSheet from '@/components/projectManagement/ProjectActionSheet';
import { PROJECT_RIPPLE, ProjectButton, ProjectSheetRow } from '@/components/projectManagement/ProjectUiParts';
import ProjectRangeBar from '@/components/projectManagement/work/views/ProjectRangeBar';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { parseDateKey } from '@/lib/services/ProjectDateRules';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectTaskFilterRules } from '@/lib/services/ProjectTaskFilterRules';
import { WORKLOAD_DAYS, projectWorkloadRules, type DayLoad, type PersonLoad } from '@/lib/services/ProjectWorkloadRules';
import type { Task, TeamMember } from '@/lib/types/project';

type WorkloadGridProps = {
  tasks: Task[];
  members: TeamMember[];
  /** Invited people as well, so their tasks carry a name. */
  people: readonly TeamMember[];
  currentUserId: string;
  weeklyHours: { [userId: string]: number | undefined };
  /** Weekly hours someone chose to share from their other projects. */
  committedElsewhere?: { [userId: string]: number | undefined };
  onSelectTask: (task: Task) => void;
};
const NAME_WIDTH = 120;
const DAY_WIDTH = 52;
const ROW_HEIGHT = 64;
const HEADER_HEIGHT = 44;
const ROWS_SHOWN = 15;

const dayName = (day: string, options: Intl.DateTimeFormatOptions): string => parseDateKey(day)?.toLocaleDateString(undefined, options) ?? day;
const taskWord = (count: number): string => `${count} ${count === 1 ? 'task' : 'tasks'}`;

/** Open work for each person on each of 14 days. Hours come from estimates; a day over someone's hours says so with a mark, not only with colour. */
export default function WorkloadGrid({ tasks, members, people, currentUserId, weeklyHours, committedElsewhere = {}, onSelectTask }: WorkloadGridProps) {
  const { colors } = useAppTheme();
  const [weeks, setWeeks] = useState(0);
  const [isShowingAll, setIsShowingAll] = useState(false);
  const [open, setOpen] = useState<{ userId: string; day: string } | null>(null);
  const today = projectInsightRules.today();
  const from = projectInsightRules.addDays(projectTaskFilterRules.weekStart(today), weeks * 7);
  const names = useMemo(() => new Map(people.map((member) => [member.id, member])), [people]);
  const rows = useMemo(() => projectWorkloadRules.rows({
    tasks, weeklyHours, from, today,
    memberIds: [...members].sort((first, second) => Number(second.id === currentUserId) - Number(first.id === currentUserId) || first.name.localeCompare(second.name)).map((member) => member.id),
  }), [currentUserId, from, members, tasks, today, weeklyHours]);
  const undated = useMemo(() => projectWorkloadRules.undated(tasks).length, [tasks]);
  const shown = isShowingAll ? rows : rows.slice(0, ROWS_SHOWN);
  const nameOf = (userId: string): string => (!userId ? 'Unassigned' : userId === currentUserId ? 'Me' : names.get(userId)?.name ?? 'Former member');
  const openRow = open ? rows.find((row) => row.userId === open.userId) : undefined;
  const openDay = openRow?.days.find((day) => day.day === open?.day);
  const line = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border };

  return (
    <View style={{ gap: 8 }}>
      <ProjectRangeBar label={`${projectInsightRules.shortDate(from)} to ${projectInsightRules.shortDate(projectInsightRules.addDays(from, WORKLOAD_DAYS - 1))}`} onBack={() => setWeeks((value) => value - 1)} onToday={() => setWeeks(0)} onNext={() => setWeeks((value) => value + 1)} />
      <View style={[styles.grid, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <View style={{ width: NAME_WIDTH, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.border }}>
          <View style={{ height: HEADER_HEIGHT }} />
          {shown.map((row) => <PersonCell key={row.userId || 'nobody'} row={row} name={nameOf(row.userId)} member={names.get(row.userId)} elsewhere={committedElsewhere[row.userId]} />)}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator accessibilityLabel="Work by day, scroll sideways">
          <View>
            <View style={{ height: HEADER_HEIGHT, flexDirection: 'row' }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              {projectWorkloadRules.days(from).map((day) => (
                <View key={day} style={styles.day}>
                  <Text style={{ color: colors.mutedText, fontSize: 12 }}>{dayName(day, { weekday: 'short' })}</Text>
                  <Text style={{ color: day === today ? colors.accentText : colors.text, fontSize: 13, fontWeight: day === today ? '800' : '600' }}>{Number(day.slice(8))}</Text>
                </View>
              ))}
            </View>
            {shown.map((row) => (
              <View key={row.userId || 'nobody'} style={[{ height: ROW_HEIGHT, flexDirection: 'row' }, line]}>
                {row.days.map((day) => <DayCell key={day.day} day={day} name={nameOf(row.userId)} onPress={() => setOpen({ userId: row.userId, day: day.day })} />)}
              </View>
            ))}
          </View>
        </ScrollView>
      </View>
      {rows.length > ROWS_SHOWN ? <ProjectButton variant="secondary" isCompact label={isShowingAll ? 'Show fewer people' : `Show all ${rows.length} people`} onPress={() => setIsShowingAll(!isShowingAll)} /> : null}
      <Text style={{ color: colors.mutedText, fontSize: 13, lineHeight: 18 }}>
        A task&apos;s estimate is spread over its working days. The warning mark means more hours than the person has that day.{undated > 0 ? ` ${taskWord(undated)} without dates ${undated === 1 ? 'is' : 'are'} not shown.` : ''}
      </Text>
      <ProjectActionSheet visible={openDay !== undefined} title={open ? `${nameOf(open.userId)}, ${dayName(open.day, { weekday: 'long', month: 'short', day: 'numeric' })}` : ''} subtitle={openDay ? hoursText(openDay, Boolean(open?.userId)) : undefined} onClose={() => setOpen(null)}>
        {openDay?.tasks.map((task) => (
          <ProjectSheetRow key={task.id} label={task.title} detail={[task.estimatedTime > 0 ? `${task.estimatedTime}h in all` : 'No estimate', projectInsightRules.dueLabel(task.dueDate, today)?.label ?? ''].filter(Boolean).join(' · ')} onPress={() => { setOpen(null); onSelectTask(task); }} />
        ))}
      </ProjectActionSheet>
    </View>
  );
}

/** Read out by a screen reader; the screen itself writes "1h". */
const hourWord = (hours: number): string => `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
const hoursText = (day: DayLoad, isPerson: boolean): string => (isPerson ? `${day.hours}h planned of ${day.capacity}h${day.isOver ? ', over their hours' : ''}` : `${day.hours}h planned`);

type PersonCellProps = { row: PersonLoad; name: string; member?: TeamMember; elsewhere?: number };

function PersonCell({ row, name, member, elsewhere }: PersonCellProps) {
  const { colors } = useAppTheme();
  const hours = row.userId && row.hasOwnHours ? `${row.hours} of ${row.capacity}h` : `${row.hours}h planned`;
  const label = `${name}. ${taskWord(row.openTasks)} open${row.overdueTasks > 0 ? `, ${row.overdueTasks} overdue` : ''}. ${hourWord(row.hours)} planned${row.userId ? ` of ${row.capacity}${row.hasOwnHours ? '' : ', 40 hours a week assumed'}` : ''}.${row.daysOver > 0 ? ` Over on ${row.daysOver} ${row.daysOver === 1 ? 'day' : 'days'}.` : ''}${elsewhere === undefined ? '' : ` ${hourWord(elsewhere)} a week in other projects.`}`;
  return (
    <View accessible accessibilityLabel={label} style={[styles.person, { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
      <View style={styles.personName}>
        {member ? <UserAvatar userId={member.id} profileImage={member.avatar} firstName={member.name} size={20} /> : <UserRound size={18} color={colors.mutedText} />}
        <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: 13, fontWeight: '700' }}>{name}</Text>
      </View>
      <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 12 }}>{taskWord(row.openTasks)}{row.overdueTasks > 0 ? <Text style={{ color: colors.destructiveText }}>, {row.overdueTasks} late</Text> : null}</Text>
      <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 12 }}>{hours}{elsewhere ? ` +${elsewhere}h` : ''}</Text>
    </View>
  );
}

type DayCellProps = { day: DayLoad; name: string; onPress: () => void };

function DayCell({ day, name, onPress }: DayCellProps) {
  const { colors } = useAppTheme();
  const count = day.tasks.length;
  const base = { backgroundColor: day.isWeekend ? colors.canvas : undefined };
  if (count === 0) return <View style={[styles.day, base]} />;
  const color = day.isOver ? colors.destructiveText : colors.successText;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${dayName(day.day, { weekday: 'long', month: 'long', day: 'numeric' })}: ${taskWord(count)}, ${hourWord(day.hours)}${day.isOver ? `, over the ${day.capacity} they have` : ''}. See the tasks`} onPress={onPress} android_ripple={PROJECT_RIPPLE} style={[styles.day, base]}>
      <View style={[styles.load, { backgroundColor: day.isOver ? colors.destructiveSurface : colors.successSurface }]}>
        {day.isOver ? <AlertTriangle size={12} color={color} /> : null}
        <Text numberOfLines={1} style={{ color, fontSize: 13, fontWeight: '700' }}>{day.hours > 0 ? `${day.hours}h` : count}</Text>
        {day.hours > 0 ? null : <Text numberOfLines={1} style={{ color, fontSize: 11 }}>{count === 1 ? 'task' : 'tasks'}</Text>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  person: { height: ROW_HEIGHT, justifyContent: 'center', gap: 1, paddingHorizontal: 8 },
  personName: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  day: { width: DAY_WIDTH, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  load: { width: DAY_WIDTH - 4, height: ROW_HEIGHT - 12, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
});
