import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Archive, ChevronDown, ChevronUp } from 'lucide-react-native';
import { PROJECT_CARD, ProjectButton, PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectService } from '@/lib/services/ProjectService';
import type { ArchivedTaskSummary } from '@/lib/types/project';

type ArchivedTasksProps = { projectId: string; canRestore: boolean };

function ArchivedTaskList({ projectId, canRestore }: ArchivedTasksProps) {
  const { colors } = useAppTheme();
  const generation = useRef(0);
  const [rows, setRows] = useState<ArchivedTaskSummary[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [restoring, setRestoring] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [announcement, setAnnouncement] = useState('');

  const load = useCallback(async (after?: string) => {
    const request = ++generation.current;
    setLoading(true);
    setError('');
    try {
      const page = await projectService.fetchArchivedTasks(projectId, after);
      if (request !== generation.current) return;
      setRows((current) => after ? [...new Map([...current, ...page.tasks].map((task) => [task.id, task])).values()] : page.tasks);
      setCursor(page.cursor);
    } catch {
      if (request !== generation.current) return;
      setRows([]);
      setCursor(null);
      setError('Could not load archived tasks. Check your access and connection.');
    } finally {
      if (request === generation.current) setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void load();
    return () => { generation.current += 1; };
  }, [load]);

  async function handleRestore(task: ArchivedTaskSummary) {
    if (!canRestore || restoring || loading) return;
    const request = generation.current;
    setRestoring(task.id);
    setError('');
    setAnnouncement('');
    try {
      await projectService.restoreTask(projectId, task.id, task.version);
      if (request !== generation.current) return;
      setRows((current) => current.filter((entry) => entry.id !== task.id));
      setAnnouncement(`${task.title} restored.`);
    } catch {
      if (request === generation.current) setError('Could not restore this task. Reload archived tasks and try again.');
    } finally {
      if (request === generation.current) setRestoring(null);
    }
  }

  return <View style={{ gap: 10 }}>
    {error ? <View style={{ gap: 8 }}>
      <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{error}</Text>
      <ProjectButton label="Reload archived tasks" variant="secondary" isDisabled={Boolean(restoring) || loading} onPress={() => void load()} />
    </View> : null}
    {announcement ? <Text accessibilityLiveRegion="polite" style={{ color: colors.accentText }}>{announcement}</Text> : null}
    {rows.map((task) => <View key={task.id} style={{ gap: 8, borderTopWidth: 1, borderColor: colors.border, paddingTop: 10 }}>
      <Text style={{ color: colors.text, fontWeight: '700' }}>{task.title}</Text>
      {task.description ? <Text numberOfLines={3} style={{ color: colors.secondaryText }}>{task.description}</Text> : null}
      {canRestore ? <ProjectButton label="Restore task" accessibilityLabel={`Restore ${task.title}`} variant="secondary"
        isBusy={restoring === task.id} busyLabel="Restoring…" isDisabled={Boolean(restoring) || loading} onPress={() => void handleRestore(task)} /> : null}
    </View>)}
    {!rows.length && !loading && !error && !cursor ? <Text style={{ color: colors.secondaryText }}>No archived tasks.</Text> : null}
    {loading && !rows.length ? <Text accessibilityLiveRegion="polite" style={{ color: colors.secondaryText }}>Loading archived tasks…</Text> : null}
    {cursor ? <ProjectButton label="Load more archived tasks" variant="secondary" isBusy={loading} busyLabel="Loading…"
      isDisabled={Boolean(restoring)} onPress={() => void load(cursor)} /> : null}
  </View>;
}

export default function ProjectArchivedTasks({ projectId, canRestore }: ArchivedTasksProps) {
  const { colors } = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  return <View style={[PROJECT_CARD, { paddingVertical: 8, borderColor: colors.border, backgroundColor: colors.surface }]}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded((value) => !value)}
      android_ripple={PROJECT_RIPPLE} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Archive size={18} color={colors.secondaryText} />
      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '800', flex: 1 }}>Archived tasks</Text>
      {expanded ? <ChevronUp size={18} color={colors.secondaryText} /> : <ChevronDown size={18} color={colors.secondaryText} />}
    </Pressable>
    {expanded ? <ArchivedTaskList projectId={projectId} canRestore={canRestore} /> : null}
  </View>;
}
