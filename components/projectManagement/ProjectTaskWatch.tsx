import { Text, View } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useProjectTaskWatch } from '@/lib/hooks/useProjectTaskWatch';
import { ProjectButton } from '@/components/projectManagement/ProjectUiParts';

type ProjectTaskWatchProps = { projectId: string; taskId: string };
export default function ProjectTaskWatch({ projectId, taskId }: ProjectTaskWatchProps) {
  const { colors } = useAppTheme();
  const watch = useProjectTaskWatch(projectId, taskId);
  return <View style={{ gap: 4, alignItems: 'flex-start' }}>
    {watch.watching === null && !watch.error ? <Text accessibilityLiveRegion="polite" style={{ color: colors.mutedText }}>Loading watch preference…</Text> : null}
    {watch.watching !== null ? <ProjectButton label={watch.watching ? 'Stop watching' : 'Watch task'} variant="secondary" isCompact isBusy={watch.working} onPress={() => void watch.toggle()} /> : null}
    {watch.watching !== null ? <Text accessibilityLiveRegion="polite" style={{ color: colors.mutedText }}>{watch.watching ? 'Watching for status updates in Ourlime.' : 'Watch to get in-app status updates.'}</Text> : null}
    {watch.error ? <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{watch.error}</Text> : null}
    {watch.error && watch.watching === null ? <ProjectButton label="Retry" variant="secondary" isCompact onPress={watch.retry} /> : null}
  </View>;
}
