import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { toast } from 'sonner-native';
import CustomModal from '@/components/ui/CustomModal';
import { ProjectNoteSheet } from '@/components/projectManagement/ProjectFormParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { lifecycleImpactErrorCode, projectLifecycleImpactService } from '@/lib/services/ProjectLifecycleImpactService';
import { CANCELLATION_NOTE_LIMIT, daysLeft } from '@/lib/services/ProjectLifecycleImpactRules';
import type { CommunityCancellationCard, CommunityImpactCard } from '@/lib/types/projectLifecycleImpact';
import { settleAll } from '@/lib/utils/settleAll';

type Pending =
  | { kind: 'cancel'; decision: 'approve'; request: CommunityCancellationCard }
  | { kind: 'impact'; decision: 'approve' | 'decline' | 'remove'; card: CommunityImpactCard };

/** "This server does not offer it" (flag off or an older server) or "not for you": hide the section quietly. */
const QUIET = ['failed-precondition', 'invalid-argument', 'permission-denied', 'not-found'];

function ActionButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const { colors } = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', borderRadius: 12, paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, opacity: disabled ? 0.55 : 1 }}>
    <Text style={{ color: colors.accentText, fontWeight: '700' }}>{label}</Text>
  </Pressable>;
}

/**
 * Round 3, in the Community's Projects tab (same as the website's CommunityProjectApprovals):
 * - EPROJECTS_CANCELLATION_APPROVALS: the Community's owner and admins approve or decline cancelling a linked project.
 * - EPROJECTS_KNOWLEDGE_REUSE: impact summary cards the Community approved; its owner and admins approve, decline or remove them.
 * Renders nothing when neither feature is offered.
 */
export function CommunityProjectApprovals({ communityId }: { communityId: string }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const [cancellations, setCancellations] = useState<CommunityCancellationCard[] | null>(null);
  const [cards, setCards] = useState<CommunityImpactCard[] | null>(null);
  const [canDecideCards, setCanDecideCards] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [declining, setDeclining] = useState<CommunityCancellationCard | null>(null);
  const [working, setWorking] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    // settleAll, not Promise.allSettled: the runtime Promise can lack it (lib/utils/settleAll.ts).
    const [cancelResult, cardResult] = await settleAll([
      projectLifecycleImpactService.communityCancellations(communityId),
      projectLifecycleImpactService.communityImpactCards(communityId),
    ]);
    setCancellations(cancelResult.status === 'fulfilled' && cancelResult.value.canDecide ? cancelResult.value.requests : cancelResult.status === 'fulfilled' ? [] : null);
    if (cardResult.status === 'fulfilled') { setCards(cardResult.value.cards); setCanDecideCards(cardResult.value.canDecide); } else setCards(null);
    const failures = [cancelResult, cardResult].flatMap((result) => (result.status === 'rejected' && !QUIET.includes(lifecycleImpactErrorCode(result.reason)) ? [result.reason] : []));
    if (failures.length) { console.error('[CommunityProjectApprovals.load] Error:', failures[0]); setError('Some project updates could not be loaded.'); }
    setLoading(false);
  }, [communityId]);

  useEffect(() => { void load(); }, [load]);

  const run = async (work: () => Promise<string>): Promise<void> => {
    setWorking(true);
    try {
      toast.success(await work());
      setPending(null);
      setDeclining(null);
      await load();
    } catch (failure: unknown) {
      console.error('[CommunityProjectApprovals.run] Error:', failure);
      toast.error(failure instanceof Error ? failure.message : 'That did not work. Try again.');
      if (lifecycleImpactErrorCode(failure) === 'aborted') void load();
      throw failure;
    } finally {
      setWorking(false);
    }
  };

  const confirmPending = async (): Promise<void> => {
    if (!pending) return;
    await run(async () => {
      if (pending.kind === 'cancel') {
        const status = await projectLifecycleImpactService.decideCancellation(pending.request.projectId, pending.request.requestId, 'approve', '');
        return status === 'expired' ? 'The request had lapsed; nothing was cancelled' : 'Cancellation approved';
      }
      if (pending.decision === 'remove') { await projectLifecycleImpactService.removeShare(pending.card.projectId); return 'Card removed'; }
      await projectLifecycleImpactService.decideShare(pending.card.projectId, pending.decision);
      return pending.decision === 'approve' ? 'Card approved' : 'Card declined';
    }).catch(() => undefined);
  };

  const showCancellations = Boolean(cancellations?.length);
  const activeCards = cards?.filter((card) => card.status === 'active') ?? [];
  const waitingCards = canDecideCards ? cards?.filter((card) => card.status === 'pending') ?? [] : [];
  if (loading && cancellations === null && cards === null) return null;
  if (!showCancellations && activeCards.length === 0 && waitingCards.length === 0 && !error) return null;

  const dialog = !pending ? null : pending.kind === 'cancel'
    ? { title: 'Approve cancelling this project?', message: `"${pending.request.projectName}" will be cancelled for its whole team. Its owner or an admin can reopen it later.`, confirm: 'Approve', type: 'danger' as const }
    : pending.decision === 'approve' ? { title: 'Show this impact card?', message: 'Members who can see this Community’s projects will see the card.', confirm: 'Show it', type: 'info' as const }
      : pending.decision === 'decline' ? { title: 'Decline this impact card?', message: 'The card will not be shown. The project can offer it again.', confirm: 'Decline', type: 'warning' as const }
        : { title: 'Remove this impact card?', message: 'The card disappears from the Community. The project’s impact summary stays published.', confirm: 'Remove', type: 'warning' as const };
  const box = { gap: 8, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 12 };

  const card = (item: CommunityImpactCard, actions: ReactNode) => (
    <View key={item.projectId} style={box}>
      <Pressable accessibilityRole="link" accessibilityLabel={`${item.title}. Open the impact summary`} onPress={() => router.push(`/projectManagement/impact/${item.projectId}`)}>
        <Text style={{ color: colors.text, fontWeight: '800', textDecorationLine: 'underline' }}>{item.title}</Text>
      </Pressable>
      {item.summary ? <Text numberOfLines={3} style={{ color: colors.secondaryText }}>{item.summary}</Text> : null}
      <Text style={{ color: colors.mutedText, fontSize: 12 }}>{item.contributorNames.length ? `Contributors: ${item.contributorNames.join(', ')}` : 'No contributors named'} · {item.acceptedDeliverableCount} accepted {item.acceptedDeliverableCount === 1 ? 'deliverable' : 'deliverables'}</Text>
      {actions}
    </View>
  );

  return <View style={{ ...box, backgroundColor: colors.surface }}>
    <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800', fontSize: 18 }}>Project updates</Text>
    {error ? <><Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{error}</Text><ActionButton label="Reload" onPress={() => void load()} /></> : null}
    {loading ? <ActivityIndicator accessibilityLabel="Loading project updates" /> : null}
    {showCancellations ? <>
      <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700' }}>Cancellation requests</Text>
      {cancellations?.map((request) => <View key={request.requestId} style={{ ...box, backgroundColor: colors.warningSurface }}>
        <Text style={{ color: colors.warningText, fontWeight: '700' }}>{request.requesterName} asked to cancel “{request.projectName}”</Text>
        <Text style={{ color: colors.warningText }}>Reason: {request.reason}</Text>
        <Text style={{ color: colors.warningText, fontSize: 12 }}>Expires in {Math.max(1, daysLeft(request.expiresAt))} {daysLeft(request.expiresAt) === 1 ? 'day' : 'days'}. Nothing changes unless you approve.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <ActionButton label="Approve cancelling" disabled={working} onPress={() => setPending({ kind: 'cancel', decision: 'approve', request })} />
          <ActionButton label="Decline" disabled={working} onPress={() => setDeclining(request)} />
        </View>
      </View>)}
    </> : null}
    {waitingCards.length ? <>
      <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700' }}>Impact summaries offered to this Community</Text>
      {waitingCards.map((item) => card(item, <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <ActionButton label="Show it" disabled={working} onPress={() => setPending({ kind: 'impact', decision: 'approve', card: item })} />
        <ActionButton label="Decline" disabled={working} onPress={() => setPending({ kind: 'impact', decision: 'decline', card: item })} />
      </View>))}
    </> : null}
    {activeCards.length ? <>
      <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700' }}>Project impact</Text>
      {activeCards.map((item) => card(item, canDecideCards ? <ActionButton label="Remove" disabled={working} onPress={() => setPending({ kind: 'impact', decision: 'remove', card: item })} /> : null))}
    </> : null}
    <CustomModal visible={dialog !== null} type={dialog?.type ?? 'info'} title={dialog?.title ?? ''} message={dialog?.message ?? ''}
      confirmText={dialog?.confirm} cancelText="Cancel" isLoading={working} onClose={() => setPending(null)} onConfirm={() => void confirmPending()} />
    <ProjectNoteSheet visible={declining !== null} title="Decline cancelling this project?" message={declining ? `"${declining.projectName}" stays as it is. The team sees your note.` : ''}
      label="Note for the team (optional)" confirmLabel="Decline" isRequired={false} maxLength={CANCELLATION_NOTE_LIMIT}
      onConfirm={async (note) => { if (declining) await run(async () => { await projectLifecycleImpactService.decideCancellation(declining.projectId, declining.requestId, 'decline', note); return 'Cancellation declined'; }); }}
      onClose={() => setDeclining(null)} />
  </View>;
}
