import { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { FolderKanban, Plus } from 'lucide-react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProjectEmptyState, ProjectIconButton, ProjectScreenHeader, ProjectSegmented } from '@/components/projectManagement/ProjectUiParts';
import SessionRetryBanner from '@/components/projectManagement/SessionRetryBanner';
import MyWorkTab from '@/components/projectManagement/work/home/MyWorkTab';
import ProjectDirectorySheets from '@/components/projectManagement/work/home/ProjectDirectorySheets';
import ProjectsTab from '@/components/projectManagement/work/home/ProjectsTab';
import { useAppData } from '@/lib/contexts/AppDataContext';
import { usePageAccess } from '@/lib/contexts/PageAccessContext';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useMyWork } from '@/lib/hooks/useMyWork';
import { useProjectDirectoryActions } from '@/lib/hooks/useProjectDirectoryActions';
import { useProjectsResource } from '@/lib/hooks/useProjectsResource';
import { projectInviteExpiryRules } from '@/lib/services/ProjectInviteExpiryRules';
import { projectService } from '@/lib/services/ProjectService';
import type { ProjectRecord, ProjectRole } from '@/lib/types/project';

type HomeTab = 'work' | 'projects';

/** The viewer's pending invitation expiry; accepted and owned projects never expire. */
const pendingInviteExpiry = (project: ProjectRecord): number | undefined => (project.membershipStatus === 'pending' ? project.inviteExpiresAtMs : undefined);

/** E-Projects home: this person's tasks across projects, and the projects themselves. */
export default function ProjectManagementScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const { projectId = '' } = useLocalSearchParams<{ projectId?: string }>();
  const { getDecision } = usePageAccess();
  const { activeUserId, nativeSession } = useAppData();
  const currentUserId = activeUserId ?? '';
  // A notice about a project (an invitation) opens on it.
  const [tab, setTab] = useState<HomeTab>(projectId ? 'projects' : 'work');
  const [openingProjectId, setOpeningProjectId] = useState<string | null>(null);
  const mutationReady = Boolean(activeUserId && nativeSession.status === 'ready' && nativeSession.uid === activeUserId);
  const { resource, refresh } = useProjectsResource(currentUserId, mutationReady);
  const myWork = useMyWork(currentUserId);

  useFocusEffect(useCallback(() => { setOpeningProjectId(null); }, [setOpeningProjectId]));
  useEffect(() => { if (projectId) setTab('projects'); }, [projectId]);

  // An invitation that expires while the list is open disappears then, without a refetch.
  const [expiryClock, setExpiryClock] = useState(0);
  const projects = useMemo(() => projectInviteExpiryRules.visible(resource.data ?? [], pendingInviteExpiry, expiryClock), [resource.data, expiryClock]);
  useEffect(() => {
    const delay = projectInviteExpiryRules.timerDelayMs(projects.map(pendingInviteExpiry), Date.now());
    if (delay === null) return;
    const timer = setTimeout(() => setExpiryClock(Date.now()), delay);
    return () => clearTimeout(timer);
  }, [projects, expiryClock]);
  const accepted = useMemo(() => projects.filter((project) => project.membershipStatus !== 'pending'), [projects]);
  const invitations = useMemo(() => projects.filter((project) => project.membershipStatus === 'pending')
    .sort((first, second) => Number(second.id === projectId) - Number(first.id === projectId)), [projectId, projects]);

  const capability = projectService.getMutationCapability('create_project', null, { signedIn: Boolean(activeUserId), sessionReady: mutationReady, pageCanMutate: getDecision('/projectManagement').canMutate });
  const blockedReason = capability.allowed ? '' : capability.reason;
  const handleOpenProject = (selectedProjectId: string): void => {
    if (openingProjectId) return;
    setOpeningProjectId(selectedProjectId);
    router.push({ pathname: '/projectManagement/[id]', params: { id: selectedProjectId } });
  };
  const actions = useProjectDirectoryActions({
    blockedReason, refresh,
    onCreated: (createdId, shouldInvite) => {
      setOpeningProjectId(createdId);
      router.push({ pathname: '/projectManagement/[id]', params: shouldInvite ? { id: createdId, invite: '1' } : { id: createdId } });
    },
  });
  const roleOf = useCallback((id: string): ProjectRole | undefined => accepted.find((project) => project.id === id)?.role, [accepted]);
  const handleCreate = (): void => actions.openSheet({ kind: 'create' });

  const headerAction = activeUserId ? <ProjectIconButton accessibilityLabel="New project" accessibilityHint="Start from a template or a blank project" onPress={handleCreate}><Plus size={24} color={colors.icon} /></ProjectIconButton> : undefined;

  return (
    <SafeAreaView /* discipline-exempt safe-area-edges: the screen header applies the top inset */ edges={['left', 'right']} style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ProjectScreenHeader title="E-Projects" onBack={() => router.back()} right={headerAction} />
      <SessionRetryBanner />
      {activeUserId ? <>
        <View style={styles.tabs}>
          <ProjectSegmented<HomeTab> accessibilityLabel="E-Projects" options={[{ value: 'work', label: 'My work' }, { value: 'projects', label: 'Projects' }]} value={tab} onChange={setTab} />
        </View>
        {tab === 'work' ? (
          <MyWorkTab key={activeUserId} myWork={myWork} currentUserId={activeUserId} invitationCount={invitations.length} roleOf={roleOf} bottomInset={insets.bottom} onAcceptInvitation={blockedReason || invitations.length !== 1 ? undefined : () => void actions.respond(invitations[0], 'accept').then(() => myWork.refresh())} invitedTo={invitations.length === 1 ? invitations[0].name : ''} isAccepting={actions.workingProjectId !== null} onShowProjects={() => setTab('projects')} onCreateProject={blockedReason ? undefined : handleCreate} />
        ) : (
          <ProjectsTab
            key={activeUserId}
            projects={accepted}
            invitations={invitations}
            currentUserId={activeUserId}
            focusedId={projectId}
            isLoading={resource.data === null && (resource.status === 'idle' || resource.status === 'hydrating')}
            error={resource.error?.message ?? ''}
            blockedReason={blockedReason}
            openingProjectId={openingProjectId}
            isDisabled={openingProjectId !== null}
            bottomInset={insets.bottom}
            actions={actions}
            onOpen={handleOpenProject}
          />
        )}
      </> : <ProjectEmptyState icon={<FolderKanban size={32} color={colors.mutedText} />} title="Sign in to use E-Projects" hint="Your projects and invitations are private to your account." />}
      <ProjectDirectorySheets actions={actions} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ tabs: { paddingHorizontal: 16, paddingVertical: 12 } });
