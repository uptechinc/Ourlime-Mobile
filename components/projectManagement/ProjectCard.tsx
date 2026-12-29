import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { AlertTriangle, FolderKanban, MoreHorizontal } from 'lucide-react-native';
import { projectColorHex } from '@/components/projectManagement/projectColors';
import { PROJECT_RIPPLE, ProjectIconButton, ProjectPill, ProjectProgressBar, projectStatusTone } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import type { ProjectDirectoryPulse } from '@/lib/services/ProjectPulseService';
import { projectLifecycleRules } from '@/lib/services/ProjectLifecycleRules';
import { PROJECT_ROLE_COPY, PROJECT_ROLE_IDS } from '@/lib/services/ProjectPermissionMatrix';
import type { ProjectRecord, ProjectRole } from '@/lib/types/project';

type ProjectCardProps = {
  project: ProjectRecord;
  /** Overdue count and next milestone; undefined while loading or for closed projects. */
  pulse?: ProjectDirectoryPulse;
  isFocused?: boolean;
  isOpening?: boolean;
  isDisabled?: boolean;
  onOpen: (projectId: string) => void;
  /** Owners and admins get a ⋯ menu (edit, status, delete). */
  onMenu?: (project: ProjectRecord) => void;
};

export const ROLE_LABELS: { [role in ProjectRole]: string } = Object.fromEntries(PROJECT_ROLE_IDS.map((role) => [role, PROJECT_ROLE_COPY[role].label])) as { [role in ProjectRole]: string };

/** One project on the projects list: identity, status and role, progress, the next date and what is overdue. */
export default function ProjectCard({ project, pulse, isFocused = false, isOpening = false, isDisabled = false, onOpen, onMenu }: ProjectCardProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const today = projectInsightRules.today();
  const statusLabel = projectLifecycleRules.label(project.status);
  const roleLine = project.isOwner ? 'You own this' : `${ROLE_LABELS[project.role]} · Owned by ${project.ownerName || 'the project owner'}`;
  const tasksLine = project.totalTasks > 0 ? `${project.completedTasks} of ${project.totalTasks} done` : 'No tasks yet';
  const nextMilestone = pulse?.nextMilestone ?? null;
  const lowerFirst = (value: string): string => value.charAt(0).toLowerCase() + value.slice(1);
  const milestoneDue = nextMilestone ? projectInsightRules.dueLabel(nextMilestone.dueDate, today) : null;
  const projectDue = project.status === 'active' || project.status === 'paused' ? projectInsightRules.dueLabel(project.dueDate, today) : null;
  const overdue = pulse?.overdueTasks ?? 0;
  const mine = pulse?.myOpenTasks ?? 0;
  const qualifier = pulse?.taskScanCapped ? 'At least ' : '';
  const milestoneLabel = pulse?.milestoneScanCapped ? 'Milestone preview' : 'Next milestone';
  const nextLine = nextMilestone ? `${nextMilestone.name}${milestoneDue ? `, ${lowerFirst(milestoneDue.label)}` : ''}` : projectDue ? projectDue.label.replace(/^Overdue/, 'Target passed') : '';
  const accessibilityLabel = [
    project.name, statusLabel, roleLine, tasksLine,
    overdue > 0 ? `${qualifier}${overdue} overdue` : '',
    mine > 0 ? `${qualifier}${mine} for you` : '',
    pulse?.taskScanCapped ? 'Task counts are partial' : '',
    nextMilestone ? `${milestoneLabel} ${nextLine}` : nextLine,
    pulse?.milestoneScanCapped ? 'Milestone preview is partial' : '',
  ].filter(Boolean).join('. ');

  return (
    <View style={[styles.card, isFocused && styles.focused, isOpening && { opacity: 0.7 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityHint="Opens the project" disabled={isDisabled} onPress={() => onOpen(project.id)} android_ripple={PROJECT_RIPPLE} style={styles.body}>
        <View style={styles.topRow}>
          <View style={[styles.tile, { backgroundColor: projectColorHex(project.color) }]}>
            {isOpening ? <ActivityIndicator size="small" color="#ffffff" /> : <FolderKanban size={20} color="#ffffff" />}
          </View>
          <View style={styles.titleBlock}>
            <Text numberOfLines={2} style={styles.title}>{project.name}</Text>
            <Text numberOfLines={1} style={styles.roleLine}>{roleLine}</Text>
          </View>
          {onMenu ? <View style={{ width: 44 }} /> : null}
        </View>
        {project.status !== 'active' || overdue > 0 || mine > 0 ? (
          <View style={styles.pills}>
            {project.status !== 'active' ? <ProjectPill label={statusLabel} tone={projectStatusTone(project.status)} /> : null}
            {overdue > 0 ? <ProjectPill label={`${overdue}${pulse?.taskScanCapped ? '+' : ''} overdue`} tone="danger" icon={<AlertTriangle size={12} color={colors.destructiveText} />} /> : null}
            {mine > 0 ? <ProjectPill label={`${mine}${pulse?.taskScanCapped ? '+' : ''} for you`} tone="info" /> : null}
          </View>
        ) : null}
        {project.totalTasks > 0 ? <ProjectProgressBar value={project.progress} accessibilityLabel={`${project.name} progress`} /> : null}
        <Text numberOfLines={1} style={styles.meta}>{[tasksLine, nextLine].filter(Boolean).join(' · ')}</Text>
      </Pressable>
      {onMenu ? (
        <View style={styles.menu}>
          <ProjectIconButton size={44} accessibilityLabel={`Options for ${project.name}`} onPress={() => onMenu(project)}>
            <MoreHorizontal size={20} color={colors.icon} />
          </ProjectIconButton>
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  focused: { borderColor: colors.accent, borderWidth: 2 },
  body: { padding: 12, gap: 8 },
  topRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  tile: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  titleBlock: { flex: 1, minWidth: 0 },
  title: { color: colors.text, fontSize: 16, fontWeight: '800', lineHeight: 21 },
  roleLine: { color: colors.mutedText, fontSize: 13 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  meta: { color: colors.mutedText, fontSize: 13 },
  menu: { position: 'absolute', top: 4, right: 4 },
});
