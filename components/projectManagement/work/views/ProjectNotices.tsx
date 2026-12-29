import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Timer } from 'lucide-react-native';
import ProjectStatusBanner from '@/components/projectManagement/ProjectStatusBanner';
import { PROJECT_GUTTER, PROJECT_RIPPLE, ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import SessionRetryBanner from '@/components/projectManagement/SessionRetryBanner';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ProjectRecord, Task } from '@/lib/types/project';

type ProjectNoticesProps = {
  project: ProjectRecord;
  statusChangedByName: string;
  canManage: boolean;
  /** The task the viewer's timer runs on, when it is in this project. */
  timerTask: Task | null;
  /** Why the tasks stopped updating; '' while they do. */
  syncError: string;
  onReactivate: () => void;
  onOpenTask: (task: Task) => void;
  onRetrySync: () => void;
};

/** Things about the whole project worth knowing in any view. Takes no room when there are none. */
export default function ProjectNotices({ project, statusChangedByName, canManage, timerTask, syncError, onReactivate, onOpenTask, onRetrySync }: ProjectNoticesProps) {
  const { colors } = useAppTheme();
  return (
    <>
      <SessionRetryBanner />
      <View style={project.status === 'active' ? styles.inset : [styles.inset, styles.padded]}>
        <ProjectStatusBanner status={project.status} changedAt={project.statusChangedAt} changedByName={statusChangedByName} canManage={canManage} onReactivate={onReactivate} projectId={project.id} />
      </View>
      {syncError ? (
        <View style={[styles.sync, { backgroundColor: colors.destructiveSurface }]}>
          <Text accessibilityRole="alert" style={{ flex: 1, color: colors.destructiveText, fontSize: 14 }}>{syncError}</Text>
          <ProjectButton label="Try again" accessibilityLabel="Load the project's tasks again" variant="secondary" isCompact onPress={onRetrySync} />
        </View>
      ) : null}
      {timerTask ? (
        <Pressable onPress={() => onOpenTask(timerTask)} android_ripple={PROJECT_RIPPLE} accessibilityRole="button" accessibilityLabel={`Timer running on ${timerTask.title}. Open the task`} style={[styles.timer, { backgroundColor: colors.successSurface }]}>
          <Timer size={18} color={colors.successText} />
          <Text numberOfLines={1} style={{ flex: 1, color: colors.successText, fontSize: 14, fontWeight: '700' }}>Timer running: {timerTask.title}</Text>
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: PROJECT_GUTTER },
  padded: { paddingVertical: 8 },
  sync: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: PROJECT_GUTTER, paddingVertical: 8 },
  timer: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: PROJECT_GUTTER },
});
