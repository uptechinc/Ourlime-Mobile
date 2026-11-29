import { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { HandHelping } from 'lucide-react-native';
import { toast } from 'sonner-native';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { EmptyPanel, PanelHeader } from '@/components/projectManagement/ProjectPanelParts';
import { ProjectButton, ProjectPill } from '@/components/projectManagement/ProjectUiParts';
import { ProjectEditSheet, ProjectTextField } from '@/components/projectManagement/ProjectFormParts';
import { formatCalendarDate } from '@/components/projectManagement/projectFormat';
import { ContributionRequestsSkeleton, contributionOfferLabel, contributionStateLabel } from '@/components/projectManagement/projectContributionFormat';
import { projectContributionRequestService } from '@/lib/services/ProjectContributionRequestService';
import { useCommunityContributionRequests } from '@/lib/hooks/useProjectContributionRequests';
import { PROJECT_CONTRIBUTION_LIMITS as LIMITS, type ProjectContributionCommunityRequest } from '@/lib/types/projectContributionRequests';
import { withCleanup } from '@/lib/utils/withCleanup';

type CommunityContributionRequestsProps = {
  communityId: string;
  /** Changes when the screen is pulled to refresh. */
  refreshKey?: number;
};

/**
 * "Help wanted" on a Community's Projects tab (website CommunityContributionRequests): open contribution requests from
 * projects linked to this Community. Members offer with a short message and can withdraw a pending offer; an accepted
 * offer arrives as a normal project invitation. Renders nothing while the server flag is off or for non-members.
 */
export default function CommunityContributionRequests({ communityId, refreshKey = 0 }: CommunityContributionRequestsProps) {
  const { colors } = useAppTheme();
  const contributions = useCommunityContributionRequests(communityId, refreshKey);
  const [offering, setOffering] = useState<ProjectContributionCommunityRequest | null>(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [withdrawing, setWithdrawing] = useState<ProjectContributionCommunityRequest | null>(null);
  const [withdrawBusy, setWithdrawBusy] = useState(false);

  if (contributions.enabled === false) return null;
  if (contributions.enabled === null && !contributions.error) return <View style={{ paddingHorizontal: 16 }}><ContributionRequestsSkeleton /></View>;

  const openOffer = (request: ProjectContributionCommunityRequest): void => { setMessage(''); setFormError(''); setOffering(request); };

  const handleOffer = async (): Promise<void> => {
    const target = offering;
    if (!target || saving) return;
    if (message.trim().length > LIMITS.message) { setFormError(`Keep your message to ${LIMITS.message} characters.`); return; }
    setSaving(true);
    setFormError('');
    try {
      await contributions.offer(target, message);
      toast.success('Offer sent. The project managers will answer it.');
      setOffering(null);
    } catch (error: unknown) {
      console.error('[CommunityContributionRequests.handleOffer] Error:', error);
      if (projectContributionRequestService.isFeatureOff(error)) { setOffering(null); toast.error(projectContributionRequestService.messageOf(error, '')); await contributions.reload(); return; }
      setFormError(projectContributionRequestService.messageOf(error, 'Your offer could not be sent. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  const confirmWithdraw = (): void => {
    const target = withdrawing;
    if (!target || withdrawBusy) return;
    setWithdrawBusy(true);
    void withCleanup(contributions.withdraw(target)
      .then(() => { toast.success('Offer withdrawn'); })
      .catch((error: unknown) => { console.error('[CommunityContributionRequests.confirmWithdraw] Error:', error); toast.error(projectContributionRequestService.messageOf(error, 'Your offer could not be withdrawn.')); void contributions.reload(); }), () => { setWithdrawBusy(false); setWithdrawing(null); });
  };

  const text = { color: colors.secondaryText, fontSize: 13, lineHeight: 19 };

  return (
    <View style={{ paddingHorizontal: 16, gap: 12 }}>
      <PanelHeader icon={<HandHelping size={18} color={colors.accent} />} title="Help wanted" description="Projects linked to this Community asking for help. If a project accepts your offer, you get a project invitation." />
      {contributions.error ? (
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="alert" style={{ color: colors.destructiveText, fontSize: 13 }}>{contributions.error}</Text>
          <ProjectButton variant="secondary" label="Try again" onPress={() => void contributions.reload()} />
        </View>
      ) : null}
      {contributions.loading && contributions.requests.length === 0 && !contributions.error ? <ContributionRequestsSkeleton /> : null}
      {!contributions.loading && contributions.requests.length === 0 && !contributions.error ? (
        <EmptyPanel icon={<HandHelping size={26} color={colors.mutedText} />} title="No open requests" message="When a linked project asks for help, it appears here." />
      ) : null}

      {contributions.requests.map((request) => {
        const state = contributionStateLabel(request.state);
        const offer = request.myOffer ? contributionOfferLabel(request.myOffer.status, true) : null;
        const facts = [
          `${request.acceptedCount} of ${request.maxContributors} accepted`,
          request.estimatedHours === null ? '' : `about ${request.estimatedHours} ${request.estimatedHours === 1 ? 'hour' : 'hours'}`,
          request.closesOn ? `offers until ${formatCalendarDate(request.closesOn)}` : '',
        ].filter(Boolean).join(' · ');
        return (
          <View key={`${request.projectId}:${request.id}`} accessible={false} style={{ padding: 14, gap: 8, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
            <View style={{ gap: 2 }}>
              <Text style={{ color: colors.mutedText, fontSize: 12, fontWeight: '700' }} numberOfLines={1}>{request.projectName}</Text>
              <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 15, fontWeight: '800' }}>{request.title}</Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <ProjectPill label={state.label} tone={state.tone} />
              {request.onProject ? <ProjectPill label="You're on this project" tone="success" /> : null}
              {!request.onProject && offer ? <ProjectPill label={`Your offer: ${offer.label}`} tone={offer.tone} /> : null}
            </View>
            {request.description ? <Text style={text}>{request.description}</Text> : null}
            {request.skills.length ? <Text style={text}>Skills: {request.skills.join(', ')}</Text> : null}
            <Text style={{ color: colors.mutedText, fontSize: 12 }}>{facts}</Text>
            {request.myOffer?.message && !request.onProject ? <Text style={text}>You wrote: {request.myOffer.message}</Text> : null}
            {request.canOffer || (request.myOffer?.status === 'pending' && !request.onProject) ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {request.canOffer ? <ProjectButton isCompact label="Offer to help" accessibilityLabel={`Offer to help with ${request.title}`} onPress={() => openOffer(request)} /> : null}
                {request.myOffer?.status === 'pending' ? <ProjectButton isCompact variant="secondary" label="Withdraw offer" accessibilityLabel={`Withdraw your offer on ${request.title}`} onPress={() => setWithdrawing(request)} /> : null}
              </View>
            ) : null}
          </View>
        );
      })}
      {contributions.loadingMore ? <ActivityIndicator color={colors.accent} accessibilityLabel="Loading more requests" /> : null}
      {contributions.hasMore && !contributions.loading && !contributions.loadingMore ? <ProjectButton variant="secondary" label="Load more requests" onPress={() => void contributions.loadMore()} /> : null}

      <ProjectEditSheet visible={offering !== null} title="Offer to help" subtitle={offering ? `${offering.title} · ${offering.projectName}` : undefined} saveLabel="Send offer" isSaving={saving} error={formError} onSave={() => void handleOffer()} onClose={() => setOffering(null)}>
        <ProjectTextField label="A short message (optional)" value={message} onChangeText={(next) => { setMessage(next); setFormError(''); }} multiline maxLength={LIMITS.message} placeholder="What you can help with and when" />
        <Text style={text}>The project managers see your name and this message. If they accept, you get a project invitation to accept.</Text>
      </ProjectEditSheet>

      <CustomModal
        visible={withdrawing !== null}
        type="warning"
        title="Withdraw your offer?"
        message={`Your offer on "${withdrawing?.title ?? ''}" is withdrawn and the project managers no longer see it as pending.`}
        confirmText="Withdraw"
        cancelText="Keep offer"
        isLoading={withdrawBusy}
        onConfirm={confirmWithdraw}
        onCancel={() => { if (!withdrawBusy) setWithdrawing(null); }}
        onClose={() => { if (!withdrawBusy) setWithdrawing(null); }}
      />
    </View>
  );
}
