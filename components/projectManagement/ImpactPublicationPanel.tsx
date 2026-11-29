import { useState } from 'react';
import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { toast } from 'sonner-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { ProjectButton, ProjectPill } from '@/components/projectManagement/ProjectUiParts';
import { ProjectEditSheet, formatWhen } from '@/components/projectManagement/ProjectFormParts';
import { useProjectLifecycleImpact } from '@/lib/hooks/useProjectLifecycleImpact';
import { lifecycleImpactErrorCode, projectLifecycleImpactService } from '@/lib/services/ProjectLifecycleImpactService';
import { impactBlockerCopy } from '@/lib/services/ProjectLifecycleImpactRules';
import type { ImpactPreview } from '@/lib/types/projectLifecycleImpact';

type Confirm = 'publish' | 'unpublish' | 'share' | 'unshare' | null;

/**
 * Round 3 (EPROJECTS_IMPACT_PUBLICATION, EPROJECTS_KNOWLEDGE_REUSE), inside the outcome card: exactly what a published
 * impact summary holds (computed by the server), why it cannot be published yet, and publish / unpublish and
 * offer-to-Community actions for owners and admins. Renders nothing when the feature is off.
 */
export default function ImpactPublicationPanel({ projectId, canManage, refreshKey }: { projectId: string; canManage: boolean; refreshKey: string }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const { state } = useProjectLifecycleImpact(projectId, refreshKey);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const publication = state?.features.impactPublication ? state.publication : null;
  if (!publication) return null;
  const share = publication.share;
  const communityName = share?.communityName ?? 'the Community';

  const copy: { [key in Exclude<Confirm, null>]: { title: string; label: string; body: string } } = {
    publish: { title: 'Publish the impact summary?', label: 'Publish', body: 'Any signed-in Ourlime member will be able to read it. It comes down at once if a contributor withdraws, if you change who is named, or if the project is reopened.' },
    unpublish: { title: 'Unpublish the impact summary?', label: 'Unpublish', body: 'The impact page stops working at once, and the Community card (if any) is removed. You can publish again later.' },
    share: { title: `Offer the summary to ${communityName}?`, label: 'Offer', body: `${communityName}'s owner or an admin decides whether it appears as a card in their Projects tab. Either side can remove it later.` },
    unshare: { title: `Remove the card from ${communityName}?`, label: 'Remove', body: 'The card disappears from the Community. The impact summary itself stays published.' },
  };

  const act = async (): Promise<void> => {
    if (!confirm || busy) return;
    setBusy(true);
    setError('');
    try {
      if (confirm === 'publish') { await projectLifecycleImpactService.publishImpact(projectId, publication.outcomeId, publication.creditRevision); toast.success('Impact summary published'); }
      if (confirm === 'unpublish') { await projectLifecycleImpactService.unpublishImpact(projectId); toast.success('Impact summary unpublished'); }
      if (confirm === 'share') { await projectLifecycleImpactService.requestShare(projectId); toast.success('Offered to the Community'); }
      if (confirm === 'unshare') { await projectLifecycleImpactService.removeShare(projectId); toast.success('Removed from the Community'); }
      setConfirm(null);
    } catch (failure: unknown) {
      console.error('[ImpactPublicationPanel.act] Error:', failure);
      if (lifecycleImpactErrorCode(failure) === 'aborted') await projectLifecycleImpactService.refresh(projectId);
      setError(failure instanceof Error ? failure.message : 'That did not work. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const open = (next: Confirm) => { setError(''); setConfirm(next); };
  return (
    <View accessible={false} style={{ gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 10 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 14, fontWeight: '800' }}>Impact summary</Text>
        <ProjectPill label={publication.published ? 'Published' : 'Not published'} tone={publication.published ? 'success' : 'neutral'} />
      </View>
      <Text style={{ color: colors.secondaryText, fontSize: 12 }}>
        {publication.published
          ? `Signed-in Ourlime members can read it${publication.publishedAt ? ` (published ${formatWhen(publication.publishedAt)})` : ''}.`
          : 'Only this summary is ever published: who benefited, lessons learned, deliverable titles, files, tasks and discussions stay with the team.'}
      </Text>
      {!publication.published && publication.blockers.length ? publication.blockers.map((blocker) => (
        <Text key={blocker} style={{ color: colors.text, fontSize: 13 }}>• {impactBlockerCopy(blocker)}</Text>
      )) : null}
      {publication.preview ? <Preview preview={publication.preview} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {publication.published ? <ProjectButton isCompact variant="secondary" label="View the impact page" onPress={() => router.push(`/projectManagement/impact/${projectId}`)} /> : null}
        {canManage && !publication.published && publication.preview && publication.blockers.length === 0 ? <ProjectButton isCompact label="Publish" onPress={() => open('publish')} /> : null}
        {canManage && publication.published ? <ProjectButton isCompact variant="secondary" label="Unpublish" onPress={() => open('unpublish')} /> : null}
        {canManage && share?.canRequest ? <ProjectButton isCompact variant="secondary" label={`Offer to ${communityName}`} onPress={() => open('share')} /> : null}
        {canManage && share && (share.status === 'pending' || share.status === 'active') ? <ProjectButton isCompact variant="secondary" label={`Remove from ${communityName}`} onPress={() => open('unshare')} /> : null}
      </View>
      {share && share.status !== 'ended' ? (
        <Text style={{ color: colors.mutedText, fontSize: 12 }}>{share.status === 'pending' ? `Waiting for ${communityName} to approve the card.` : share.status === 'active' ? `Shown as a card in ${communityName}'s Projects tab.` : `${communityName} declined the card.`}</Text>
      ) : null}
      <ProjectEditSheet visible={confirm !== null} title={confirm ? copy[confirm].title : ''} subtitle={confirm ? copy[confirm].body : ''} saveLabel={confirm ? copy[confirm].label : ''} isSaving={busy} error={error} onSave={() => void act()} onClose={() => { if (!busy) setConfirm(null); }}>
        {confirm === 'publish' && publication.preview ? <Preview preview={publication.preview} /> : <View />}
      </ProjectEditSheet>
    </View>
  );
}

function Preview({ preview }: { preview: ImpactPreview }) {
  const { colors } = useAppTheme();
  return (
    <View accessible accessibilityLabel="What would be published" style={{ gap: 4, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border, borderRadius: 12, padding: 10 }}>
      <Text style={{ color: colors.mutedText, fontSize: 11, fontWeight: '800' }}>WHAT WOULD BE PUBLISHED</Text>
      <Text style={{ color: colors.text, fontSize: 14, fontWeight: '800' }}>{preview.title}</Text>
      {preview.summary ? <Text style={{ color: colors.text, fontSize: 13 }}>{preview.summary}</Text> : null}
      {preview.results ? <Text style={{ color: colors.text, fontSize: 13 }}>{preview.results}</Text> : null}
      <Text style={{ color: colors.secondaryText, fontSize: 13 }}>{preview.acceptedDeliverableCount} accepted {preview.acceptedDeliverableCount === 1 ? 'deliverable' : 'deliverables'}</Text>
      <Text style={{ color: colors.secondaryText, fontSize: 13 }}>{preview.contributorNames.length ? `Contributors: ${preview.contributorNames.join(', ')}` : 'No contributors named.'}</Text>
    </View>
  );
}
