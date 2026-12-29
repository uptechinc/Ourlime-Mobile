import { useCallback, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app } from '@/lib/firebaseConfig';
import ProjectActionSheet from '@/components/projectManagement/ProjectActionSheet';
import { PROJECT_RIPPLE, ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { MY_SHARED_HOURS_PROJECT_LIMIT, type MySharedHours, type ProjectAllocationInput } from '@/lib/types/projectAvailability';

type LoadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: MySharedHours }
  | { status: 'unavailable' }
  | { status: 'error'; message: string };

function isFeatureOff(cause: unknown): boolean {
  if (!cause || typeof cause !== 'object' || !('details' in cause)) return false;
  const details = (cause as { details?: unknown }).details;
  return Boolean(details && typeof details === 'object' && (details as { reason?: unknown }).reason === 'feature-off');
}

/**
 * EPROJECTS_CROSS_PROJECT_AVAILABILITY: a directory entry that opens the signed-in person's own hours and due work
 * across their projects. Nobody else can see this view.
 */
export default function MySharedHoursSheet() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const [visible, setVisible] = useState(false);
  const [state, setState] = useState<LoadState>({ status: 'idle' });
  const generation = useRef(0);

  const load = useCallback(async () => {
    const current = ++generation.current;
    setState({ status: 'loading' });
    try {
      const { data } = await httpsCallable<ProjectAllocationInput, MySharedHours>(getFunctions(app), 'manageProjectAvailability')({ action: 'my_hours' });
      if (current === generation.current) setState({ status: 'ready', data });
    } catch (cause: unknown) {
      if (current !== generation.current) return;
      if (isFeatureOff(cause)) { setState({ status: 'unavailable' }); return; }
      console.error('[MySharedHoursSheet.load] Error:', cause instanceof Error ? cause.message : 'Unknown error');
      setState({ status: 'error', message: cause instanceof Error ? cause.message : 'Could not load your shared hours.' });
    }
  }, []);

  const handleOpen = () => {
    setVisible(true);
    if (state.status !== 'ready' && state.status !== 'loading') void load();
  };

  return (
    <View>
      <ProjectButton variant="secondary" label="My shared hours across my projects" accessibilityHint="Only you can see this view" onPress={handleOpen} />
      <ProjectActionSheet visible={visible} title="My shared hours" subtitle="Only you can see this. Active projects and open work due in the next 7 days." onClose={() => setVisible(false)}>
        <View style={{ gap: 12, paddingHorizontal: 16, paddingBottom: 8 }}>
          {state.status === 'loading' ? <Text accessibilityLiveRegion="polite" style={{ color: colors.secondaryText }}>Loading your shared hours…</Text> : null}
          {state.status === 'unavailable' ? <Text style={{ color: colors.secondaryText }}>This view is not available yet.</Text> : null}
          {state.status === 'error' ? <View style={{ gap: 8 }}>
            <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{state.message}</Text>
            <ProjectButton label="Try again" variant="secondary" onPress={() => void load()} />
          </View> : null}
          {state.status === 'ready' ? <>
            <Text style={{ color: colors.text, fontWeight: '800' }}>
              {state.data.totalWeeklyHours}h a week shared across {state.data.projects.length} {state.data.projects.length === 1 ? 'project' : 'projects'}
            </Text>
            {state.data.truncated ? <Text style={{ color: colors.secondaryText }}>Showing the first {MY_SHARED_HOURS_PROJECT_LIMIT} active projects.</Text> : null}
            {state.data.projects.length === 0 ? <Text style={{ color: colors.secondaryText }}>You are not in any active projects.</Text> : state.data.projects.map((project) => (
              <View key={project.projectId} style={{ gap: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
                <Pressable accessibilityRole="link" accessibilityLabel={`Open ${project.name}`} android_ripple={PROJECT_RIPPLE} style={{ minHeight: 44, justifyContent: 'center' }}
                  onPress={() => { setVisible(false); router.push({ pathname: '/projectManagement/[id]', params: { id: project.projectId } }); }}>
                  <Text style={{ color: colors.text, fontWeight: '700' }}>{project.name}</Text>
                  <Text style={{ color: colors.secondaryText }}>{project.weeklyHours === null ? 'No hours shared' : `${project.weeklyHours}h a week`}</Text>
                </Pressable>
                {project.dueSoon.length === 0 ? <Text style={{ color: colors.secondaryText }}>No open work due in the next 7 days.</Text> : project.dueSoon.map((task) => (
                  <Text key={task.taskId} style={{ color: task.overdue ? colors.destructiveText : colors.text }}>
                    {task.title} · {task.overdue ? `overdue (was due ${task.dueDate})` : `due ${task.dueDate}`}
                  </Text>
                ))}
                {project.dueSoonTruncated ? <Text style={{ color: colors.secondaryText }}>More open work is due; open the project to see it all.</Text> : null}
              </View>
            ))}
            <ProjectButton label="Refresh" variant="secondary" onPress={() => void load()} />
          </> : null}
        </View>
      </ProjectActionSheet>
    </View>
  );
}
