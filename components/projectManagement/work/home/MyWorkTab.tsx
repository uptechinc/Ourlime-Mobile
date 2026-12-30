import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { AlarmClock, CheckCircle2, ChevronRight, CloudOff, ListChecks, Mail, UserRoundCheck } from 'lucide-react-native';
import { ProjectChip, ProjectEmptyState } from '@/components/projectManagement/ProjectUiParts';
import MyWorkSkeleton from '@/components/projectManagement/work/home/MyWorkSkeleton';
import MyWorkTaskRow from '@/components/projectManagement/work/home/MyWorkTaskRow';
import QuickAddBar from '@/components/projectManagement/work/home/QuickAddBar';
import RemindersSheet from '@/components/projectManagement/work/home/RemindersSheet';
import DateSheet from '@/components/projectManagement/work/pickers/DateSheet';
import { peopleLabel } from '@/components/projectManagement/work/pickers/pickerPeople';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { MyWorkActions } from '@/lib/hooks/useMyWork';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { projectMyWorkRules, type MyWorkRow, type MyWorkView } from '@/lib/services/ProjectMyWorkRules';
import type { MyWorkState } from '@/lib/services/ProjectMyWorkService';
import { projectQuickDateRules } from '@/lib/services/ProjectQuickDateRules';
import type { ProjectRole } from '@/lib/types/project';
import type { WorkTask } from '@/lib/types/projectWork';
import CopyrightFooter from '@/components/ui/CopyrightFooter';

type MyWorkTabProps = {
  myWork: MyWorkState & MyWorkActions;
  currentUserId: string;
  invitationCount: number;
  roleOf: (projectId: string) => ProjectRole | undefined;
  bottomInset: number;
  onShowProjects: () => void;
  /** Accepts the only invitation; undefined when there is none, more than one, or nothing can be changed. */
  onAcceptInvitation?: () => void;
  invitedTo: string;
  isAccepting: boolean;
  /** Undefined while projects cannot be changed. */
  onCreateProject?: () => void;
};

const VIEWS: { id: MyWorkView; label: string; emptyTitle: string; emptyHint: string }[] = [
  { id: 'assigned', label: 'Assigned to me', emptyTitle: 'Nothing on your list', emptyHint: 'Tasks given to you in any project show here.' },
  { id: 'delegated', label: 'Given to others', emptyTitle: 'Nothing given to others', emptyHint: 'Tasks you make for someone else show here until they are done.' },
  { id: 'done', label: 'Done', emptyTitle: 'Nothing finished yet', emptyHint: 'Tasks you finished in the last 14 days show here.' },
];

/** This person's tasks across every project, with reminders on top and quick add below. */
export default function MyWorkTab({ myWork, currentUserId, invitationCount, roleOf, bottomInset, onShowProjects, onAcceptInvitation, invitedTo, isAccepting, onCreateProject }: MyWorkTabProps) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const [view, setView] = useState<MyWorkView>('assigned');
  const [isRemindersOpen, setIsRemindersOpen] = useState(false);
  const [rescheduling, setRescheduling] = useState<WorkTask | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const { work, error, isLoading, finish, reopen, reschedule, refresh } = myWork;
  const today = projectInsightRules.today();
  const rows = useMemo(() => (work ? projectMyWorkRules.rows(work, view, today) : []), [today, view, work]);
  const names = useMemo(() => new Map((work?.projects ?? []).flatMap((project) => project.members.map((person) => [person.userId, person.name] as const))), [work?.projects]);
  const addable = useMemo(() => (work?.projects ?? []).filter((project) => project.canCreate), [work?.projects]);
  const copy = VIEWS.find((entry) => entry.id === view) ?? VIEWS[0];
  const nextReminder = work?.reminders[0];

  const openTask = useCallback((projectId: string, taskId: string): void => { router.push({ pathname: '/projectManagement/[id]', params: { id: projectId, task: taskId, from: 'work' } }); }, [router]);
  const handleOpen = useCallback((task: WorkTask): void => openTask(task.projectId, task.taskId), [openTask]);
  const handleToggle = useCallback((task: WorkTask): void => { void (task.status === 'done' ? reopen(task) : finish(task)); }, [finish, reopen]);
  const handleRefresh = async (): Promise<void> => {
    setIsRefreshing(true);
    await refresh();
    setIsRefreshing(false);
  };

  const renderRow = ({ item }: { item: MyWorkRow }) => {
    if (item.kind === 'group') return <Text accessibilityRole="header" style={[styles.group, { color: item.id === 'overdue' ? colors.destructiveText : colors.secondaryText }]}>{item.label}<Text style={styles.count}>{`  ${item.count}`}</Text></Text>;
    if (item.kind === 'step') {
      const { step } = item;
      const isLate = Boolean(step.dueDate) && (step.dueDate ?? '').slice(0, 10) < today;
      const details = [step.taskTitle, step.projectName].filter(Boolean).join(' · ');
      const due = step.dueDate ? projectInsightRules.shortDate(step.dueDate, today) : '';
      return <PickerRow role="button" label={step.title} detail={details} accessibilityLabel={[step.title, due ? `due ${due}` : '', details, 'checklist item. Opens the task'].filter(Boolean).join(', ')} leading={<ListChecks size={20} color={colors.icon} />} trailing={due ? <Text style={{ color: isLate ? colors.destructiveText : colors.secondaryText, fontSize: 13, fontWeight: '600' }}>{due}</Text> : null} onPress={() => openTask(step.projectId, step.taskId)} />;
    }
    const { task } = item;
    return (
      <MyWorkTaskRow
        task={task}
        dueText={projectMyWorkRules.dueText(task, item.group, today)}
        isOverdue={item.group === 'overdue'}
        peopleText={view === 'delegated' ? peopleLabel(task.assignees, (id) => names.get(id) ?? 'Member', currentUserId) : ''}
        onOpen={handleOpen}
        onToggle={handleToggle}
        onReschedule={setRescheduling}
      />
    );
  };

  const header = (
    <View>
      {error && work ? (
        <View style={styles.notice}>
          <CloudOff size={16} color={colors.mutedText} />
          <Text accessibilityRole="alert" style={{ flex: 1, color: colors.mutedText, fontSize: 13, lineHeight: 18 }}>Showing your saved list. {error}</Text>
        </View>
      ) : null}
      {invitationCount > 0 && !(work?.projects.length === 0 && onAcceptInvitation) ? <PickerRow role="button" label={invitationCount === 1 ? '1 project invitation' : `${invitationCount} project invitations`} leading={<Mail size={20} color={colors.accentText} />} trailing={<ChevronRight size={20} color={colors.icon} />} onPress={onShowProjects} /> : null}
      {work ? <PickerRow role="button" label="Reminders" detail={nextReminder ? `${nextReminder.title} · ${projectQuickDateRules.timeLabel(nextReminder.remindAt)}` : undefined} leading={<AlarmClock size={20} color={colors.icon} />} trailing={<View style={styles.trailing}>{work.reminders.length > 0 ? <Text style={{ color: colors.mutedText, fontSize: 14 }}>{work.reminders.length}</Text> : null}<ChevronRight size={20} color={colors.icon} /></View>} onPress={() => setIsRemindersOpen(true)} /> : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.views}>
        {VIEWS.map((entry) => <ProjectChip key={entry.id} label={entry.label} count={work && entry.id !== 'done' ? work[entry.id].length + (entry.id === 'assigned' ? work.steps?.length ?? 0 : 0) : undefined} isSelected={entry.id === view} onPress={() => setView(entry.id)} />)}
      </ScrollView>
    </View>
  );

  const renderEmpty = () => {
    if (!work) {
      return error && !isLoading
        ? <ProjectEmptyState icon={<CloudOff size={32} color={colors.mutedText} />} title="Your tasks could not be loaded" hint={error} secondaryLabel="Try again" onSecondary={() => void refresh()} />
        : <MyWorkSkeleton />;
    }
    if (work.projects.length === 0 && onAcceptInvitation) {
      return <ProjectEmptyState icon={<Mail size={32} color={colors.mutedText} />} title={`You are invited to ${invitedTo}`} hint="Accept, and the tasks given to you show here." actionLabel={isAccepting ? 'Joining…' : 'Accept'} onAction={isAccepting ? undefined : onAcceptInvitation} secondaryLabel="See the invitation" onSecondary={onShowProjects} />;
    }
    if (work.projects.length === 0) {
      return <ProjectEmptyState icon={<CheckCircle2 size={32} color={colors.mutedText} />} title="Your tasks will be here" hint="Start a project or join one, and everything given to you shows in one list." actionLabel={onCreateProject ? 'Start a project' : undefined} onAction={onCreateProject} />;
    }
    return <ProjectEmptyState icon={view === 'delegated' ? <UserRoundCheck size={32} color={colors.mutedText} /> : <CheckCircle2 size={32} color={colors.mutedText} />} title={copy.emptyTitle} hint={copy.emptyHint} />;
  };

  return (
    <KeyboardSafeView style={styles.screen} onKeyboardChange={setIsKeyboardOpen}>
      <View style={styles.screen}>
        <FlashList
          data={rows}
          renderItem={renderRow}
          keyExtractor={(row) => (row.kind === 'group' ? `group:${row.id}:${row.label}` : row.kind === 'step' ? `step:${row.step.projectId}:${row.step.taskId}:${row.step.stepId}` : `${row.task.projectId}:${row.task.taskId}`)}
          getItemType={(row) => row.kind}
          extraData={[view, colors, names]}
          keyboardShouldPersistTaps="handled"
          ListHeaderComponent={header}
          ListEmptyComponent={renderEmpty()}
          ListFooterComponent={<>{work?.truncated ? <Text style={[styles.footer, { color: colors.mutedText }]}>There are more tasks than this list can hold. Open a project to see all of its tasks.</Text> : null}<CopyrightFooter /></>}
          refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={() => void handleRefresh()} tintColor={colors.accent} />}
          contentContainerStyle={{ paddingBottom: 24 + (addable.length ? 0 : bottomInset) }}
        />
      </View>
      {addable.length > 0 ? <QuickAddBar projects={addable} roleOf={roleOf} currentUserId={currentUserId} bottomInset={isKeyboardOpen ? 0 : bottomInset} onAdd={myWork.add} /> : null}
      <DateSheet visible={rescheduling !== null} value={rescheduling?.dueDate} minimum={rescheduling?.startDate ?? ''} onSelect={(dueDate) => { if (rescheduling) void reschedule(rescheduling, dueDate); }} onClose={() => setRescheduling(null)} />
      <RemindersSheet visible={isRemindersOpen} reminders={work?.reminders ?? []} projects={work?.projects ?? []} currentUserId={currentUserId} actions={myWork} onOpenTask={openTask} onClose={() => setIsRemindersOpen(false)} />
    </KeyboardSafeView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  trailing: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  views: { gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  count: { fontWeight: '500' },
  group: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4, fontSize: 13, lineHeight: 20, fontWeight: '700' },
  footer: { paddingHorizontal: 16, paddingVertical: 16, fontSize: 13, lineHeight: 18 },
});
