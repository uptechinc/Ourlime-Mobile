import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Award, Users } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { PROJECT_GUTTER, ProjectButton, ProjectEmptyState, ProjectScreenHeader, ProjectSection } from '@/components/projectManagement/ProjectUiParts';
import { formatWhen } from '@/components/projectManagement/ProjectFormParts';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { lifecycleImpactErrorCode, projectLifecycleImpactService } from '@/lib/services/ProjectLifecycleImpactService';
import type { PublicImpactRecord } from '@/lib/types/projectLifecycleImpact';

type LoadError = 'not-found' | 'unavailable' | 'failed';

/**
 * Round 3 (EPROJECTS_IMPACT_PUBLICATION): the read-only impact summary of a completed project, for any signed-in member
 * (the website's /projectManagement/impact/{id}). It holds only what an owner or admin published with every named
 * contributor's consent; the server re-checks those conditions on every read.
 */
export default function ProjectImpactScreen() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const projectId = typeof id === 'string' ? id : '';
  const [impact, setImpact] = useState<PublicImpactRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<LoadError | null>(null);

  const load = useCallback(async () => {
    if (!projectId) { setLoading(false); setError('not-found'); return; }
    setLoading(true);
    setError(null);
    try {
      const record = await projectLifecycleImpactService.publicImpact(projectId);
      setImpact(record);
      if (!record) setError('not-found');
    } catch (failure: unknown) {
      console.error('[ProjectImpactScreen.load] Error:', failure);
      setImpact(null);
      const code = lifecycleImpactErrorCode(failure);
      setError(code === 'not-found' ? 'not-found' : code === 'failed-precondition' || code === 'invalid-argument' ? 'unavailable' : 'failed');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => { void load(); }, [load]);

  const header = <ProjectScreenHeader title="Project impact" onBack={() => router.back()} />;
  return (
    <SafeAreaView /* discipline-exempt safe-area-edges: the header above applies the top inset */ edges={['left', 'right']} style={{ flex: 1, backgroundColor: colors.canvas }}>
      {header}
      {loading ? <ActivityIndicator accessibilityLabel="Loading the impact summary" style={{ marginTop: 40 }} color={colors.accent} /> : !impact ? (
        <View style={{ padding: PROJECT_GUTTER }}>
          <ProjectEmptyState
            icon={<Award size={28} color={colors.mutedText} />}
            title={error === 'unavailable' ? 'Impact summaries are not available yet' : error === 'failed' ? 'Something went wrong' : 'Impact summary not found'}
            hint={error === 'unavailable' ? 'This part of Ourlime is not switched on yet.' : error === 'failed' ? 'The impact summary could not be loaded. Try again.' : 'It may not be published, or it was taken down.'}
            actionLabel={error === 'failed' ? 'Try again' : undefined}
            onAction={error === 'failed' ? () => void load() : undefined}
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: PROJECT_GUTTER, gap: 14, paddingBottom: 40 }}>
          <View style={{ gap: 4 }}>
            <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 22, fontWeight: '900' }}>{impact.title}</Text>
            <Text style={{ color: colors.mutedText, fontSize: 13 }}>{impact.completedAt ? `Completed ${formatWhen(impact.completedAt)}` : 'Completed'}{impact.publishedAt ? ` · Published ${formatWhen(impact.publishedAt)}` : ''}</Text>
          </View>
          {impact.summary ? (
            <ProjectSection title="What the project achieved" icon={<Award size={18} color={colors.accentText} />}>
              <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20 }}>{impact.summary}</Text>
              {impact.results ? <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20 }}>{impact.results}</Text> : null}
              <Text style={{ color: colors.secondaryText, fontSize: 13 }}>{impact.acceptedDeliverableCount} accepted {impact.acceptedDeliverableCount === 1 ? 'deliverable' : 'deliverables'}</Text>
            </ProjectSection>
          ) : null}
          <ProjectSection title="Contributors" icon={<Users size={18} color={colors.accentText} />}>
            <Text style={{ color: colors.text, fontSize: 14 }}>{impact.contributorNames.length ? impact.contributorNames.join(', ') : 'No contributors are named.'}</Text>
            <Text style={{ color: colors.mutedText, fontSize: 12 }}>Only people who agreed to be named are listed.</Text>
          </ProjectSection>
          <ProjectButton variant="secondary" label="Back" onPress={() => router.back()} />
          <CopyrightFooter />
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
