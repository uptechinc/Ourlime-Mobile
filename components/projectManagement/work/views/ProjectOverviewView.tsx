import { useMemo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { CheckCircle2, ChevronRight, Clock, Link2 } from 'lucide-react-native';
import LearningContextChip from '@/components/projectManagement/LearningContextChip';
import { PROJECT_RIPPLE, ProjectButton, ProjectSection } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectInsightRules, type ProjectNextActionId } from '@/lib/services/ProjectInsightRules';
import type { ProjectTaskFilter } from '@/lib/services/ProjectTaskFilterRules';
import type { Milestone, ProjectRecord, Task } from '@/lib/types/project';

type ProjectOverviewViewProps = {
  project: ProjectRecord;
  tasks: Task[];
  milestones: Milestone[];
  /** Accepted people. */
  memberCount: number;
  ownerName: string;
  currentUserId: string;
  /** Settings and status can be changed. */
  canManage: boolean;
  canWrite: boolean;
  onOpenTask: (task: Task) => void;
  onOpenFiltered: (filter: Partial<ProjectTaskFilter>) => void;
  onCreateTask: () => void;
  onInvite: () => void;
  onEditDetails: () => void;
  onAddMilestone: () => void;
  onOpenMilestones: () => void;
  onChangeStatus: () => void;
  /** The project's other records: budget, outcome, links, meetings, history. */
  children?: ReactNode;
};
const MAX_ATTENTION = 5;

/** What the project is for, what needs attention and what to do next. Progress is in the header and people have their own view, so neither is repeated here. */
export default function ProjectOverviewView({ project, tasks, milestones, memberCount, ownerName, currentUserId, canManage, canWrite, onOpenTask, onOpenFiltered, onCreateTask, onInvite, onEditDetails, onAddMilestone, onOpenMilestones, onChangeStatus, children }: ProjectOverviewViewProps) {
  const { colors } = useAppTheme();
  const today = projectInsightRules.today();
  const attention = useMemo(() => projectInsightRules.attention(tasks, today), [tasks, today]);
  const next = useMemo(() => projectInsightRules.nextMilestone(milestones), [milestones]);
  const purpose = project.description.trim();
  const isDraft = project.status === 'draft';
  const actions = projectInsightRules.nextActions({ tasks, milestones, memberCount, canManage, canWrite, hasPurpose: Boolean(purpose), userId: currentUserId, today })
    // A draft is started, not finished, overdue work has its own block, and someone's own tasks are in My work.
    .filter((action) => action.id !== 'review_overdue' && action.id !== 'add_purpose' && action.id !== 'my_tasks' && (!isDraft || action.id !== 'wrap_up'));
  const run: { [id in ProjectNextActionId]: () => void } = {
    add_first_task: onCreateTask, invite_member: onInvite, add_milestone: onAddMilestone, add_purpose: onEditDetails, wrap_up: onChangeStatus,
    assign_tasks: () => onOpenFiltered({ people: ['unassigned'], state: 'open' }), my_tasks: () => onOpenFiltered({ people: [currentUserId], state: 'open' }), review_overdue: () => onOpenFiltered({ due: 'overdue' }),
  };
  const facts = [
    { label: 'Owner', value: ownerName },
    ...(project.dueDate ? [{ label: 'Target date', value: projectInsightRules.shortDate(project.dueDate, today) }] : []),
  ];
  const muted = { color: colors.mutedText, fontSize: 14, lineHeight: 20 };
  return (
    <View style={{ gap: 12 }}>
      <ProjectSection>
        <Text style={purpose ? { color: colors.text, fontSize: 15, lineHeight: 22 } : muted}>{purpose || (canManage ? 'Say in a line or two what this project should achieve.' : 'No purpose written yet.')}</Text>
        <View style={styles.facts}>{facts.map((fact) => <Text key={fact.label} style={{ color: colors.mutedText, fontSize: 14 }}>{fact.label}: <Text style={{ color: colors.text, fontWeight: '700' }}>{fact.value}</Text></Text>)}</View>
        {canManage && !purpose ? <ProjectButton label="Add a purpose" variant="secondary" isCompact onPress={onEditDetails} /> : null}
        {canManage && isDraft ? <ProjectButton label="Start project" isCompact onPress={onChangeStatus} accessibilityHint="Moves this draft to active" /> : null}
        <LearningContextChip projectId={project.id} />
      </ProjectSection>

      <ProjectSection title="Needs attention" style={styles.rows}>
        {attention.length === 0 ? <View style={styles.calm}><CheckCircle2 size={18} color={colors.accentText} /><Text style={[muted, { flex: 1 }]}>Nothing is overdue or waiting on other work.</Text></View> : null}
        {attention.slice(0, MAX_ATTENTION).map(({ task, isOverdue, blockedBy }) => {
          const detail = [isOverdue ? projectInsightRules.dueLabel(task.dueDate, today)?.label : '', blockedBy.length > 0 ? `Waiting on ${blockedBy.map((blocker) => blocker.title).join(', ')}` : ''].filter(Boolean).join(' · ');
          return <OverviewRow key={task.id} title={task.title} detail={detail} detailColor={isOverdue ? colors.destructiveText : colors.warningText} icon={isOverdue ? <Clock size={18} color={colors.destructiveText} /> : <Link2 size={18} color={colors.warningText} />} onPress={() => onOpenTask(task)} />;
        })}
        {attention.length > MAX_ATTENTION ? <ProjectButton variant="secondary" isCompact label={`See all ${attention.length}`} onPress={() => onOpenFiltered(attention.some((item) => item.isOverdue) ? { due: 'overdue' } : { isWaiting: true })} /> : null}
      </ProjectSection>

      {next || actions.length > 0 ? (
        <ProjectSection title="Next" style={styles.rows}>
          {next ? <OverviewRow title={next.name} detail={['Milestone', projectInsightRules.dueLabel(next.dueDate, today)?.label ?? 'No date'].join(' · ')} onPress={onOpenMilestones} /> : null}
          {actions.map((action) => <OverviewRow key={action.id} title={action.title} detail={action.detail} onPress={run[action.id]} />)}
        </ProjectSection>
      ) : null}
      {children}
    </View>
  );
}

type OverviewRowProps = { title: string; detail: string; detailColor?: string; icon?: ReactNode; onPress: () => void };

function OverviewRow({ title, detail, detailColor, icon, onPress }: OverviewRowProps) {
  const { colors } = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${detail}`} onPress={onPress} android_ripple={PROJECT_RIPPLE} style={styles.row}>
      {icon}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={2} style={{ color: colors.text, fontSize: 15, fontWeight: '700' }}>{title}</Text>
        <Text numberOfLines={2} style={{ color: detailColor ?? colors.mutedText, fontSize: 13, lineHeight: 18 }}>{detail}</Text>
      </View>
      <ChevronRight size={18} color={colors.mutedText} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  facts: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 4 },
  rows: { gap: 4 },
  calm: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderRadius: 8, overflow: 'hidden' },
});
