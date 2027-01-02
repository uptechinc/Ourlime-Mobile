import { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CloudOff, FolderKanban, Link2Off, LogIn } from 'lucide-react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { projectColorHex } from '@/components/projectManagement/projectColors';
import { ProjectButton, ProjectEmptyState, ProjectScreenHeader } from '@/components/projectManagement/ProjectUiParts';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAppData } from '@/lib/contexts/AppDataContext';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useProjectJoin } from '@/lib/hooks/useProjectJoin';
import { deepLinkService } from '@/lib/services/DeepLinkService';
import { PROJECT_ROLE_COPY, projectPermissions } from '@/lib/services/ProjectPermissionMatrix';
import { projectInvitePath } from '@/lib/types/projectWork';

/** A project's invite link: what the project is, and one button to join it. */
export default function JoinProjectScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { activeUserId } = useAppData();
  const { token = '' } = useLocalSearchParams<{ token: string }>();
  const handleJoined = useCallback((projectId: string): void => { router.replace({ pathname: '/projectManagement/[id]', params: { id: projectId } }); }, [router]);
  const { state, isJoining, join, retry } = useProjectJoin(token, activeUserId ?? '', handleJoined);
  const showProjects = (): void => router.replace('/projectManagement');
  const handleBack = (): void => { if (router.canGoBack()) router.back(); else showProjects(); };
  // The link is kept, so signing in comes back to it.
  const handleSignIn = async (): Promise<void> => {
    const resolution = deepLinkService.resolve(projectInvitePath(token));
    if (resolution.kind === 'internal') await deepLinkService.rememberPendingResolution(resolution).catch(() => undefined);
    router.replace('/(auth)/login');
  };

  const renderContent = () => {
    if (!activeUserId) return <ProjectEmptyState icon={<LogIn size={32} color={colors.mutedText} />} title="Sign in to join this project" actionLabel="Sign in" onAction={() => void handleSignIn()} />;
    if (state.status === 'error') return <ProjectEmptyState icon={<CloudOff size={32} color={colors.mutedText} />} title="This link could not be opened" hint={state.message} secondaryLabel="Try again" onSecondary={retry} />;
    if (state.status === 'closed') return <ProjectEmptyState icon={<Link2Off size={32} color={colors.mutedText} />} title="This link does not work" hint={state.message || 'Ask someone in the project for a new one.'} secondaryLabel="Show my projects" onSecondary={showProjects} />;
    if (state.status === 'loading') {
      return <View accessible accessibilityRole="progressbar" accessibilityLabel="Opening the invite link" style={styles.project}><Skeleton width={64} height={64} borderRadius={16} /><Skeleton width="60%" height={24} /><Skeleton width="44%" height={16} /><Skeleton height={48} borderRadius={12} style={styles.button} /></View>;
    }
    const { name, color, memberCount, role, alreadyMember, ownerName } = state.project;
    const people = [ownerName ? `Owned by ${ownerName}` : '', `${memberCount} ${memberCount === 1 ? 'person' : 'people'}`].filter(Boolean).join(' · ');
    const roleCopy = projectPermissions.isRole(role) ? PROJECT_ROLE_COPY[role] : null;
    return (
      <View style={styles.project}>
        <View style={[styles.icon, { backgroundColor: projectColorHex(color) }]}><FolderKanban size={32} color="#ffffff" /></View>
        <Text accessibilityRole="header" style={[styles.name, { color: colors.text }]}>{name}</Text>
        <Text style={[styles.detail, { color: colors.mutedText }]}>{people}</Text>
        {alreadyMember ? <Text style={[styles.detail, { color: colors.mutedText }]}>You are already in this project.</Text> : null}
        {roleCopy && !alreadyMember ? <Text style={[styles.detail, { color: colors.mutedText }]}>{`You will join as ${/^[aeiou]/i.test(roleCopy.label) ? 'an' : 'a'} ${roleCopy.label.toLowerCase()}. ${roleCopy.description}`}</Text> : null}
        <ProjectButton label={alreadyMember ? 'Open project' : 'Join project'} isBusy={isJoining} busyLabel="Joining" onPress={() => void join()} style={styles.button} />
      </View>
    );
  };

  return (
    <SafeAreaView /* discipline-exempt safe-area-edges: the screen header applies the top inset */ edges={['left', 'right']} style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ProjectScreenHeader title="Join project" onBack={handleBack} />
      <View style={styles.content}>{renderContent()}</View>
      <View style={{ paddingBottom: insets.bottom }}><CopyrightFooter /></View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, justifyContent: 'center', padding: 24 },
  project: { alignItems: 'center', gap: 12 },
  icon: { width: 64, height: 64, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  name: { fontSize: 22, lineHeight: 28, fontWeight: '800', textAlign: 'center' },
  detail: { fontSize: 15, lineHeight: 22, textAlign: 'center' },
  button: { alignSelf: 'stretch', marginTop: 12 },
});
