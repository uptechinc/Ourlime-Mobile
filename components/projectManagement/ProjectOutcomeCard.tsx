import { useCallback, useEffect, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { Award } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { ProjectButton, ProjectPill, ProjectSection, type ProjectTone } from '@/components/projectManagement/ProjectUiParts';
import { ProjectEditSheet, formatWhen } from '@/components/projectManagement/ProjectFormParts';
import { projectOperationsService } from '@/lib/services/ProjectOperationsService';
import { myCredit, outcomePreview } from '@/lib/services/ProjectImpactRules';
import type { OutcomeCreditStatus, ProjectOutcome, ProjectStatus, TeamMember } from '@/lib/types/project';
import ImpactPublicationPanel from '@/components/projectManagement/ImpactPublicationPanel';
import { useProjectLifecycleImpact } from '@/lib/hooks/useProjectLifecycleImpact';

type ProjectOutcomeCardProps = {
  projectId: string;
  outcomeId: string;
  nameOf: (uid: string) => string;
  currentUserId?: string;
  /** Accepted members (owner included); only they can be named or shown in the preview. */
  teamMembers?: TeamMember[];
  /** Owner or accepted admin: may name contributors while the project is completed. */
  canManage?: boolean;
  projectStatus?: ProjectStatus;
};

const CREDIT_COPY: { [status in OutcomeCreditStatus]: { label: string; tone: ProjectTone } } = {
  pending: { label: 'Waiting for their answer', tone: 'neutral' },
  consented: { label: 'Agreed to be named', tone: 'success' },
  declined: { label: 'Not named', tone: 'warning' },
};

/**
 * The outcome recorded when the project was completed: summary, who benefited, results, lessons and accepted
 * deliverables. Managers can name contributors; each named person decides whether a future impact page may name them.
 * The preview shows only what such a page could show today. Nothing is published.
 */
export default function ProjectOutcomeCard({ projectId, outcomeId, nameOf, currentUserId = '', teamMembers = [], canManage = false, projectStatus }: ProjectOutcomeCardProps) {
  const { colors } = useAppTheme();
  const [outcome, setOutcome] = useState<ProjectOutcome | null>(null);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);
  const [naming, setNaming] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [formError, setFormError] = useState('');
  const { state: round3 } = useProjectLifecycleImpact(projectId);
  const publicationOn = round3?.features.impactPublication === true;

  const load = useCallback(async () => {
    setLoadError('');
    try {
      setOutcome(await projectOperationsService.outcome(projectId, outcomeId));
    } catch (error: unknown) {
      console.error('[ProjectOutcomeCard.load] Error:', error);
      setOutcome(null);
      setLoadError('The outcome could not be loaded.');
    }
  }, [outcomeId, projectId]);

  useEffect(() => {
    let active = true;
    setOutcome(null);
    projectOperationsService.outcome(projectId, outcomeId)
      .then((value) => { if (active) setOutcome(value); })
      .catch((error: unknown) => { console.error('[ProjectOutcomeCard.load] Error:', error); if (active) setLoadError('The outcome could not be loaded.'); });
    return () => { active = false; };
  }, [outcomeId, projectId]);

  if (loadError) {
    return (
      <ProjectSection title="Outcome" icon={<Award size={18} color={colors.accent} />}>
        <Text accessibilityRole="alert" style={{ color: colors.destructiveText, fontSize: 13 }}>{loadError}</Text>
        <ProjectButton isCompact variant="secondary" label="Try again" onPress={() => void load()} />
      </ProjectSection>
    );
  }
  if (!outcome) return null;
  const isAcceptedMember = (uid: string) => teamMembers.some((member) => member.id === uid && (member.isOwner || member.membershipStatus !== 'pending'));
  const credits = Object.entries(outcome.credits);
  const mine = myCredit(outcome.credits, currentUserId);
  const preview = outcomePreview(outcome, isAcceptedMember);
  const completed = projectStatus === 'completed';
  const block = (label: string, value: string) => (value ? <View style={{ gap: 2 }}>
    <Text style={{ color: colors.secondaryText, fontSize: 12, fontWeight: '800' }}>{label}</Text>
    <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20 }}>{value}</Text>
  </View> : null);

  const handleAnswer = async (consent: boolean): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      await projectOperationsService.consentToCredit(projectId, outcomeId, consent);
      toast.success(consent ? 'You agreed to be named' : 'You will not be named');
      await load();
    } catch (error: unknown) {
      console.error('[ProjectOutcomeCard.handleAnswer] Error:', error);
      toast.error(error instanceof Error ? error.message : 'Your answer could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveContributors = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setFormError('');
    try {
      await projectOperationsService.nameContributors(projectId, outcomeId, selected, outcome.creditRevision);
      toast.success('Contributors saved');
      setNaming(false);
      await load();
    } catch (error: unknown) {
      console.error('[ProjectOutcomeCard.handleSaveContributors] Error:', error);
      const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code).replace(/^functions\//, '') : '';
      if (code === 'aborted') { await load(); setFormError('Contributors changed since you opened this. We refreshed them; check and save again.'); }
      else setFormError(error instanceof Error ? error.message : 'Contributors could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ProjectSection title="Outcome" icon={<Award size={18} color={colors.accent} />}>
      {block('Summary', outcome.summary || 'No summary was written when the project was completed.')}
      {block('Who benefited', outcome.beneficiaries)}
      {block('Results', outcome.results)}
      {block('Lessons learned', outcome.lessons)}
      {outcome.acceptedDeliverables.length > 0 ? block('Accepted deliverables', outcome.acceptedDeliverables.map((deliverable) => deliverable.title).join(', ')) : null}
      <Text style={{ color: colors.mutedText, fontSize: 12 }}>Recorded by {nameOf(outcome.recordedBy)}{outcome.recordedAt ? `, ${formatWhen(outcome.recordedAt)}` : ''}. {publicationOn ? 'Visible to project members only. Only the impact summary below can be published.' : 'Visible to project members only. Nothing is published.'}</Text>

      {mine ? (
        <View accessible accessibilityLabel="Your contributor credit" style={{ gap: 6, borderWidth: 1, borderColor: colors.successBorder, backgroundColor: colors.successSurface, borderRadius: 12, padding: 10 }}>
          <Text style={{ color: colors.text, fontSize: 13, fontWeight: '800' }}>You are named as a contributor</Text>
          <Text style={{ color: colors.secondaryText, fontSize: 12 }}>{mine.status === 'consented' ? 'You agreed that an impact page may name you. You can withdraw at any time.' : mine.status === 'declined' ? 'You chose not to be named. Nothing names you.' : 'Nothing names you unless you agree. You can change your answer later.'}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {mine.status !== 'consented' && completed ? <ProjectButton isCompact label="Agree to be named" onPress={() => void handleAnswer(true)} isBusy={busy} isDisabled={busy} /> : null}
            {mine.status !== 'declined' ? <ProjectButton isCompact variant="secondary" label={mine.status === 'consented' ? 'Withdraw' : 'Do not name me'} onPress={() => void handleAnswer(false)} isDisabled={busy} /> : null}
          </View>
        </View>
      ) : null}

      {credits.length > 0 || (canManage && completed) ? (
        <View style={{ gap: 6 }}>
          <Text style={{ color: colors.secondaryText, fontSize: 12, fontWeight: '800' }}>Contributors</Text>
          {credits.length === 0 ? <Text style={{ color: colors.mutedText, fontSize: 12 }}>No contributors named yet.</Text> : credits.map(([uid, credit]) => (
            <View key={uid} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              <Text style={{ color: colors.text, fontSize: 13 }}>{nameOf(uid)}</Text>
              <ProjectPill label={CREDIT_COPY[credit.status].label} tone={CREDIT_COPY[credit.status].tone} />
            </View>
          ))}
          {canManage && completed ? <ProjectButton isCompact variant="secondary" label="Name contributors" onPress={() => { setFormError(''); setSelected(Object.keys(outcome.credits)); setNaming(true); }} isDisabled={busy} /> : null}
        </View>
      ) : null}

      {publicationOn ? (
        <ImpactPublicationPanel projectId={projectId} canManage={canManage} refreshKey={`${outcomeId}:${outcome.creditRevision}:${credits.map(([uid, credit]) => `${uid}=${credit.status}`).join(',')}:${projectStatus ?? ''}`} />
      ) : null}

      {credits.length > 0 && !publicationOn ? (
        <View style={{ gap: 4, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 10 }}>
          <Text style={{ color: colors.text, fontSize: 13, fontWeight: '800' }}>Impact preview (not published)</Text>
          <Text style={{ color: colors.mutedText, fontSize: 12 }}>What a public impact page could show. Public pages are not available yet. Who benefited and lessons learned stay with the team.</Text>
          {preview.summary ? <Text style={{ color: colors.text, fontSize: 13 }}>{preview.summary}</Text> : null}
          {preview.results ? <Text style={{ color: colors.text, fontSize: 13 }}>{preview.results}</Text> : null}
          {preview.deliverables.length ? <Text style={{ color: colors.secondaryText, fontSize: 13 }}>Delivered: {preview.deliverables.join(', ')}</Text> : null}
          <Text style={{ color: colors.secondaryText, fontSize: 13 }}>{preview.contributorIds.length ? `Contributors: ${preview.contributorIds.map(nameOf).join(', ')}` : 'No contributor has agreed to be named yet.'}</Text>
          {preview.waitingCount ? <Text style={{ color: colors.mutedText, fontSize: 12 }}>{preview.waitingCount} {preview.waitingCount === 1 ? 'person has' : 'people have'} not answered yet and will not be named until they agree.</Text> : null}
        </View>
      ) : null}

      <ProjectEditSheet visible={naming} title="Name contributors" subtitle="Each person you name is asked whether an impact page may name them. Nobody is named without agreeing, and people already named keep their answer." saveLabel="Save" isSaving={busy} error={formError} onSave={() => void handleSaveContributors()} onClose={() => setNaming(false)}>
        {teamMembers.filter((member) => isAcceptedMember(member.id)).map((member) => (
          <View key={member.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
            <Text style={{ flex: 1, color: colors.text, fontSize: 14 }}>{member.name}</Text>
            <Switch value={selected.includes(member.id)} onValueChange={(next) => setSelected((previous) => (next ? [...previous, member.id] : previous.filter((id) => id !== member.id)))} accessibilityLabel={`Name ${member.name} as a contributor`} />
          </View>
        ))}
      </ProjectEditSheet>
    </ProjectSection>
  );
}
