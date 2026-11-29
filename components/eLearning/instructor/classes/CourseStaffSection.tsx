import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import CustomModal from '@/components/ui/CustomModal';
import { ELearningButton, ELearningChip, StatusPill, type ELearningTone } from '@/components/eLearning/ELearningParts';
import { FieldMessage, FormField, Segmented, ToggleRow } from '@/components/eLearning/instructor/InstructorForm';
import { courseStaffingService } from '@/lib/services/CourseStaffingService';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { CourseCohort } from '@/lib/types/course';
import type { CommunityLinkingMode, CourseStaffingOverview, CourseStaffInvitationStatus } from '@/lib/types/courseStaffing';

type CourseStaffSectionProps = { courseId: string; activeCohorts: CourseCohort[] };
type Pending = { kind: 'transfer' } | { kind: 'cancel_transfer' } | { kind: 'revoke'; inviteeId: string; name: string };

const STATUS: { [status in CourseStaffInvitationStatus]: { label: string; tone: ELearningTone } } = {
  pending: { label: 'Waiting', tone: 'warning' },
  accepted: { label: 'Accepted', tone: 'success' },
  declined: { label: 'Declined', tone: 'neutral' },
  revoked: { label: 'Withdrawn', tone: 'neutral' },
  expired: { label: 'Expired', tone: 'neutral' },
};
const MODES: readonly { value: CommunityLinkingMode; label: string }[] = [
  { value: 'open', label: 'Any Community' },
  { value: 'approval', label: 'Ask me first' },
  { value: 'closed', label: 'No links' },
];
const MODE_HINTS: { [mode in CommunityLinkingMode]: string } = {
  open: 'Community owners and admins can show this course. A link never enrolls anyone or opens lessons.',
  approval: 'Each Community request waits here for you to approve or decline it.',
  closed: 'Requests are refused and links other people made stop showing. Your own Communities can still link it.',
};
const message = (error: unknown, fallback: string): string => (error instanceof Error && error.message ? error.message : fallback);
const formatDay = (value: string | null): string => (value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');

/**
 * Course staff for the course's instructor (or an administrator), in the app: invite assistants to named classes (they
 * accept or decline from their teaching invitations), withdraw open invitations, choose whether Communities may link the
 * course and answer their requests, and offer the course to another verified instructor. The server checks every action.
 */
export default function CourseStaffSection({ courseId, activeCohorts }: CourseStaffSectionProps) {
  const { colors } = useAppTheme();
  const [overview, setOverview] = useState<CourseStaffingOverview | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [inviteName, setInviteName] = useState('');
  const [inviteCohorts, setInviteCohorts] = useState<string[]>([]);
  const [transferName, setTransferName] = useState('');
  const [keepAsAssistant, setKeepAsAssistant] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setOverview(await courseStaffingService.getOverview(courseId));
    } catch (error) {
      console.error('[CourseStaffSection.load] Error:', message(error, 'Unknown error'));
      setLoadError('Course staff could not load.');
    }
  }, [courseId]);

  useEffect(() => { void load(); }, [load]);

  const act = async (key: string, work: () => Promise<string>) => {
    setBusy(key);
    setActionError(null);
    setNotice(null);
    try {
      setNotice(await work());
      await load();
    } catch (error) {
      console.error('[CourseStaffSection.act] Error:', message(error, 'Unknown error'));
      setActionError(message(error, 'Please try again.'));
    } finally {
      setBusy(null);
    }
  };

  const confirmPending = () => {
    const current = pending;
    setPending(null);
    if (!current) return;
    if (current.kind === 'transfer') {
      void act('transfer', async () => {
        await courseStaffingService.proposeTransfer(courseId, transferName, keepAsAssistant);
        setTransferName('');
        return 'Offer sent. Nothing changes until they accept.';
      });
    } else if (current.kind === 'cancel_transfer') {
      void act('transfer', async () => { await courseStaffingService.cancelTransfer(courseId); return 'Offer withdrawn.'; });
    } else {
      void act(`revoke-${current.inviteeId}`, async () => { await courseStaffingService.revoke(courseId, current.inviteeId); return 'Invitation withdrawn.'; });
    }
  };

  const sectionStyle = { gap: 12, padding: 16, borderWidth: 1, borderColor: colors.border, borderRadius: 16, backgroundColor: colors.surface } as const;
  if (loadError) {
    return <View style={sectionStyle}>
      <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800', fontSize: 17 }}>Course staff</Text>
      <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{loadError}</Text>
      <ELearningButton label="Try again" variant="secondary" onPress={() => void load()} />
    </View>;
  }
  if (!overview) return <View style={sectionStyle}><ActivityIndicator accessibilityLabel="Loading course staff" /></View>;

  const transfer = overview.transfer?.status === 'pending' ? overview.transfer : null;
  const pendingCopy = pending?.kind === 'transfer'
    ? { title: `Offer this course to @${transferName.trim()}?`, body: `They must be a verified instructor. When they accept, they become the instructor and you lose instructor access${keepAsAssistant ? ', staying as an assistant of every class' : ''}. Open assistant invitations are withdrawn.`, confirm: 'Send offer', type: 'warning' as const }
    : pending?.kind === 'cancel_transfer'
      ? { title: 'Withdraw the hand-over?', body: 'You stay the instructor. You can offer the course again later.', confirm: 'Withdraw', type: 'danger' as const }
      : { title: `Withdraw the invitation to ${pending?.kind === 'revoke' ? pending.name : ''}?`, body: 'They can no longer accept it.', confirm: 'Withdraw', type: 'danger' as const };

  return <View style={sectionStyle}>
    <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800', fontSize: 17 }}>Course staff</Text>
    {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.successText }}>{notice}</Text> : null}
    {actionError ? <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{actionError}</Text> : null}

    <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700' }}>Invite an assistant</Text>
    <Text style={{ color: colors.secondaryText }}>They see the roster and grade the work of the classes you choose, once they accept. Assistants must be adults and cannot be learners here. Invitations expire after 14 days.</Text>
    {activeCohorts.length === 0 ? <Text style={{ color: colors.secondaryText }}>Add an open class first.</Text> : <>
      <FormField label="Ourlime username" required value={inviteName} onChange={setInviteName} placeholder="username" maxLength={50} autoCapitalize="none" />
      <Text style={{ color: colors.text, fontWeight: '600' }}>Classes</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {activeCohorts.map((cohort) => <ELearningChip key={cohort.id} label={cohort.name} isSelected={inviteCohorts.includes(cohort.id)}
          onPress={() => setInviteCohorts((current) => (current.includes(cohort.id) ? current.filter((id) => id !== cohort.id) : [...current, cohort.id]))} />)}
      </View>
      <ELearningButton label="Send invitation" busyLabel="Sending…" isBusy={busy === 'invite'} isDisabled={busy !== null || !inviteName.trim() || inviteCohorts.length === 0}
        onPress={() => void act('invite', async () => {
          await courseStaffingService.invite(courseId, inviteName, inviteCohorts);
          setInviteName('');
          setInviteCohorts([]);
          return 'Invitation sent. They become an assistant when they accept.';
        })} />
    </>}
    {overview.invitations.slice(0, 20).map((invitation) => <View key={invitation.id} style={{ gap: 6, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        <Text style={{ color: colors.text, fontWeight: '700' }}>{invitation.inviteeName}</Text>
        <StatusPill label={STATUS[invitation.status].label} tone={STATUS[invitation.status].tone} />
      </View>
      <Text style={{ color: colors.secondaryText }}>{invitation.cohortNames.join(', ') || 'Classes'}{invitation.status === 'pending' && invitation.expiresAt ? ` · expires ${formatDay(invitation.expiresAt)}` : ''}</Text>
      {invitation.status === 'pending' ? <ELearningButton label="Withdraw" variant="danger" accessibilityLabel={`Withdraw the invitation to ${invitation.inviteeName}`} isDisabled={busy !== null}
        onPress={() => setPending({ kind: 'revoke', inviteeId: invitation.inviteeId, name: invitation.inviteeName })} /> : null}
    </View>)}

    <Segmented label="Who may show this course in a Community" options={MODES} value={overview.communityLinking} hint={MODE_HINTS[overview.communityLinking]}
      onChange={(mode) => { if (busy === null && mode !== overview.communityLinking) void act('mode', async () => { await courseStaffingService.setCommunityLinking(courseId, mode); return 'Community linking saved.'; }); }} />
    {overview.communityRequests.map((request) => <View key={request.id} style={{ gap: 8, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: colors.warningSurface }}>
      <Text style={{ color: colors.text }}><Text style={{ fontWeight: '700' }}>{request.communityName}</Text> wants to show this course · asked by {request.requestedByName}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <ELearningButton label="Approve" isDisabled={busy !== null} isBusy={busy === `approve-${request.id}`}
          onPress={() => void act(`approve-${request.id}`, async () => {
            const decided = await courseStaffingService.decideCommunityLink(request.id, true);
            return decided.status === 'approved' ? 'The Community now shows your course.' : 'That Community no longer exists, so the request expired.';
          })} />
        <ELearningButton label="Decline" variant="secondary" isDisabled={busy !== null}
          onPress={() => void act(`decline-${request.id}`, async () => { await courseStaffingService.decideCommunityLink(request.id, false); return 'Request declined.'; })} />
      </View>
    </View>)}

    <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '700' }}>Hand over this course</Text>
    {transfer ? <>
      <Text style={{ color: colors.text }}>Offered to {transfer.toName}{transfer.expiresAt ? ` until ${formatDay(transfer.expiresAt)}` : ''}. Waiting for their answer.</Text>
      <ELearningButton label="Withdraw offer" variant="danger" isDisabled={busy !== null} onPress={() => setPending({ kind: 'cancel_transfer' })} />
    </> : <>
      <FormField label="New instructor's username" required value={transferName} onChange={setTransferName} placeholder="username" maxLength={50} autoCapitalize="none" />
      <FieldMessage hint="Offer the course to another verified instructor. Nothing changes until they accept." />
      <ToggleRow label="Stay on as an assistant" description="Keep grading and seeing the rosters of every class after the hand-over." value={keepAsAssistant} onChange={setKeepAsAssistant} />
      <ELearningButton label="Offer course" variant="secondary" isDisabled={busy !== null || !transferName.trim()} onPress={() => setPending({ kind: 'transfer' })} />
    </>}

    <CustomModal visible={pending !== null} type={pendingCopy.type} title={pendingCopy.title} message={pendingCopy.body} confirmText={pendingCopy.confirm} cancelText="Cancel"
      onConfirm={confirmPending} onCancel={() => setPending(null)} onClose={() => setPending(null)} />
  </View>;
}
