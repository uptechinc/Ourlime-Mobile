import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { FolderOpen } from 'lucide-react-native';
import { projectReviewHref } from '@/components/projectManagement/projectReviewRoute';
import { PROJECT_GUTTER, ProjectEmptyState, ProjectScreenHeader } from '@/components/projectManagement/ProjectUiParts';
import TaskListSkeleton from '@/components/projectManagement/work/views/TaskListSkeleton';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectOperationsService } from '@/lib/services/ProjectOperationsService';
import type { ProjectLoadError } from '@/lib/types/project';

const LOAD_ERRORS: { [error in ProjectLoadError]: { title: string; message: string; canRetry: boolean } } = {
  'not-found': { title: 'Project not found', message: 'This project does not exist or may have been deleted.', canRetry: false },
  'permission-denied': { title: 'No access', message: 'You do not have permission to view this project. It may be private, or you may have been removed from it.', canRetry: false },
  'network-error': { title: 'Connection problem', message: 'We could not reach the server. Check your connection and try again.', canRetry: true },
  unknown: { title: 'Something went wrong', message: 'An unexpected error occurred while loading this project.', canRetry: true },
};

function StateScreen({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  return (
    <SafeAreaView /* discipline-exempt safe-area-edges: the screen header applies the top inset */ edges={['left', 'right']} style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ProjectScreenHeader title={title} onBack={() => router.back()} />
      {children}
    </SafeAreaView>
  );
}

export function ProjectSignedOut() {
  const { colors } = useAppTheme();
  return <StateScreen title="E-Projects"><ProjectEmptyState icon={<FolderOpen size={40} color={colors.mutedText} />} title="Sign in to view this project" /></StateScreen>;
}

/** The view bar and the list in their own places. */
export function ProjectLoading() {
  const { colors } = useAppTheme();
  return (
    <StateScreen title="Project">
      <View style={[styles.bar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>{[32, 44, 64, 64, 72].map((width, index) => <Skeleton key={`${index}:${width}`} width={width} height={14} />)}</View>
      <TaskListSkeleton />
    </StateScreen>
  );
}

type ProjectUnavailableProps = { projectId: string; error: ProjectLoadError; onRetry: () => void };

/** Why the project cannot be shown. A client or reviewer who follows the project's link goes to their review page. */
export function ProjectUnavailable({ projectId, error, onRetry }: ProjectUnavailableProps) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const copy = LOAD_ERRORS[error];
  const mayBeReviewer = error === 'permission-denied' || error === 'not-found';

  useEffect(() => {
    if (!mayBeReviewer) return;
    let active = true;
    void projectOperationsService.reviewAccess(projectId).then((record) => {
      if (active && record) router.replace(projectReviewHref(projectId));
    }).catch(() => undefined);
    return () => { active = false; };
  }, [mayBeReviewer, projectId, router]);

  return (
    <StateScreen title="Project">
      <View style={styles.message}>
        <ProjectEmptyState icon={<FolderOpen size={44} color={colors.mutedText} />} title={copy.title} hint={copy.message} actionLabel={copy.canRetry ? 'Try again' : undefined} onAction={copy.canRetry ? onRetry : undefined} secondaryLabel="Back to projects" onSecondary={() => router.replace('/projectManagement')} />
      </View>
    </StateScreen>
  );
}

const styles = StyleSheet.create({
  bar: { height: 44, flexDirection: 'row', alignItems: 'center', gap: 24, paddingHorizontal: PROJECT_GUTTER, borderBottomWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  message: { flex: 1, justifyContent: 'center' },
});
