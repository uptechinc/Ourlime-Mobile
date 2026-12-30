import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Briefcase, Building2, CalendarDays, Flag, Globe2, ListChecks, Lock, Users } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useAppData } from '@/lib/contexts/AppDataContext';
import {
  PROJECT_GUTTER, PROJECT_RIPPLE, ProjectEmptyState, ProjectPill, ProjectProgressBar, ProjectScreenHeader, ProjectSection, projectStatusTone,
} from '@/components/projectManagement/ProjectUiParts';
import { formatCalendarDate } from '@/components/projectManagement/projectFormat';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { projectConnectionService } from '@/lib/services/ProjectConnectionService';
import { projectLifecycleRules } from '@/lib/services/ProjectLifecycleRules';
import type { PublicProjectView } from '@/lib/types/project';

/**
 * The read-only public page of a project (Wave 3, website /projectManagement/[projectId]/public): name, purpose,
 * progress, milestone counts and linked Events and Jobs. Never tasks, files or the people on the team. A project that is
 * not public (or a draft, or cancelled) reads as "This project isn't public".
 */
export default function PublicProjectScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const projectId = typeof id === 'string' ? id : '';
  const { colors } = useAppTheme();
  const { activeUserId } = useAppData();
  const [project, setProject] = useState<PublicProjectView | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (): Promise<void> => {
    if (!projectId || !activeUserId) return;
    setError('');
    try {
      setProject(await projectConnectionService.publicProject(projectId));
    } catch (failure: unknown) {
      console.error('[PublicProjectScreen.load] Error:', failure);
      setProject(null);
      setError('The project could not be loaded. Check your connection and try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeUserId, projectId]);
  useEffect(() => { void load(); }, [load]);

  const header = <ProjectScreenHeader title={project?.name ?? 'Public project'} subtitle="Public page" onBack={() => router.back()} />;
  const shell = { flex: 1, backgroundColor: colors.canvas } as const;
  if (loading) return <SafeAreaView /* discipline-exempt safe-area-edges: the header above applies the top inset */ edges={['left', 'right']} style={shell}>{header}<ActivityIndicator style={{ marginTop: 40 }} color={colors.accent} /></SafeAreaView>;
  if (!project) {
    return <SafeAreaView /* discipline-exempt safe-area-edges: the header above applies the top inset */ edges={['left', 'right']} style={shell}>
      {header}
      <View style={{ flex: 1, justifyContent: 'center', padding: PROJECT_GUTTER }}>
        <ProjectEmptyState
          icon={<Lock size={40} color={colors.mutedText} />}
          title={error ? 'Something went wrong' : "This project isn't public"}
          hint={error || 'Its team keeps it private, or the link is no longer valid.'}
          actionLabel="Try again"
          onAction={() => { setLoading(true); void load(); }}
          secondaryLabel="Back"
          onSecondary={() => router.back()}
        />
      </View>
    </SafeAreaView>;
  }

  const muted = { color: colors.mutedText, fontSize: 13, lineHeight: 18 } as const;
  const status = projectLifecycleRules.read(project.status);

  return (
    <SafeAreaView /* discipline-exempt safe-area-edges: the header above applies the top inset */ edges={['left', 'right']} style={shell}>
      {header}
      <ScrollView contentContainerStyle={{ padding: PROJECT_GUTTER, gap: 12, paddingBottom: 48 }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor="#10b981" />}>
        <ProjectSection>
          <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 20, fontWeight: '900' }}>{project.name}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {status ? <ProjectPill label={projectLifecycleRules.label(status)} tone={projectStatusTone(status)} /> : null}
            <ProjectPill label="Public" tone="info" icon={<Globe2 size={12} color={colors.text} />} />
            {project.context === 'organization' && project.organizationName ? <ProjectPill label={project.organizationName} tone="info" icon={<Building2 size={12} color={colors.text} />} /> : null}
          </View>
          {project.description ? <Text style={{ color: colors.secondaryText, fontSize: 14, lineHeight: 20 }}>{project.description}</Text> : null}
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={muted}>Progress</Text>
              <Text style={{ color: colors.text, fontSize: 13, fontWeight: '800' }}>{Math.round(project.progress)}%</Text>
            </View>
            <ProjectProgressBar value={project.progress} accessibilityLabel="Project progress" />
          </View>
          {project.tags.length > 0 ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{project.tags.map((tag) => <ProjectPill key={tag} label={`#${tag}`} tone="neutral" />)}</View> : null}
          <Text style={muted}>{project.ownerName ? `Run by ${project.ownerName}` : 'Run by its team'} · {project.memberCount} {project.memberCount === 1 ? 'member' : 'members'}{project.dueDate ? ` · Target ${formatCalendarDate(project.dueDate)}` : ''}</Text>
        </ProjectSection>

        <ProjectSection title="Work" icon={<ListChecks size={18} color={colors.accentText} />}>
          <Text style={muted}>{project.tasks.done} of {project.tasks.total} {project.tasks.total === 1 ? 'task' : 'tasks'} done · {project.tasks.open} open</Text>
        </ProjectSection>

        <ProjectSection title="Milestones" icon={<Flag size={18} color={colors.accentText} />}>
          <Text style={muted}>{project.milestones.total === 0 ? 'No milestones yet.' : `${project.milestones.completed} of ${project.milestones.total} reached`}{project.milestones.nextDueDate ? ` · Next due ${formatCalendarDate(project.milestones.nextDueDate)}` : ''}</Text>
        </ProjectSection>

        {project.links.length > 0 ? (
          <ProjectSection title="Events and Jobs" icon={<Users size={18} color={colors.accentText} />}>
            {project.links.map((link) => {
              const Icon = link.kind === 'event' ? CalendarDays : Briefcase;
              return (
                <Pressable key={`${link.kind}:${link.targetId}`} android_ripple={PROJECT_RIPPLE} accessibilityRole="link" accessibilityLabel={`${link.kind === 'event' ? 'Event' : 'Job'}: ${link.title}`}
                  onPress={() => (link.kind === 'event' ? router.push({ pathname: '/events/[id]', params: { id: link.targetId } }) : router.push({ pathname: '/jobs/[id]', params: { id: link.targetId } }))}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
                  <Icon size={18} color={colors.accentText} />
                  <Text numberOfLines={1} style={{ flex: 1, color: colors.text, fontSize: 14, fontWeight: '700' }}>{link.title || (link.kind === 'event' ? 'Event' : 'Job')}</Text>
                  {link.date ? <Text style={muted}>{link.date.slice(0, 10)}</Text> : null}
                </Pressable>
              );
            })}
          </ProjectSection>
        ) : null}
        <Text style={[muted, { textAlign: 'center' }]}>Tasks, files and the people on the team stay private.</Text>
        <CopyrightFooter />
      </ScrollView>
    </SafeAreaView>
  );
}
