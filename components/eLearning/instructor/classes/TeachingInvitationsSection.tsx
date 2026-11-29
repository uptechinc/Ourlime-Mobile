import { useCallback, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import CustomModal from '@/components/ui/CustomModal';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { courseStaffingService } from '@/lib/services/CourseStaffingService';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { CourseTransferView, MyTeachingInvitations } from '@/lib/types/courseStaffing';

type TeachingInvitationsSectionProps = { hideWhenEmpty?: boolean };

const message = (error: unknown, fallback: string): string => (error instanceof Error && error.message ? error.message : fallback);
const formatDay = (value: string | null): string => (value ? new Date(value).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '');

/**
 * The member's open teaching invitations in the app: to assist named classes of a course, and to take over a course.
 * Accepting an assistant invitation starts access to those classes; taking over a course is confirmed first.
 */
export default function TeachingInvitationsSection({ hideWhenEmpty = false }: TeachingInvitationsSectionProps) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const [data, setData] = useState<MyTeachingInvitations | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [offer, setOffer] = useState<CourseTransferView | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await courseStaffingService.getMine());
      setError(null);
    } catch (failure) {
      console.error('[TeachingInvitationsSection.load] Error:', message(failure, 'Unknown error'));
      setError('Your invitations could not load.');
    }
  }, []);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const act = async (key: string, work: () => Promise<string>, openCourse?: string) => {
    setBusy(key);
    setNotice(null);
    setError(null);
    try {
      setNotice(await work());
      await load();
      if (openCourse) router.push({ pathname: '/eLearning/instructor/classes/[courseId]', params: { courseId: openCourse } });
    } catch (failure) {
      console.error('[TeachingInvitationsSection.act] Error:', message(failure, 'Unknown error'));
      setError(message(failure, 'Your answer could not be saved.'));
    } finally {
      setBusy(null);
    }
  };

  const total = (data?.invitations.length ?? 0) + (data?.transfers.length ?? 0);
  if (hideWhenEmpty && !error && !notice && total === 0) return null;
  const card = { gap: 8, padding: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12 } as const;

  return <View style={{ gap: 12, padding: 16, borderWidth: 1, borderColor: colors.border, borderRadius: 16, backgroundColor: colors.surface }}>
    <Text accessibilityRole="header" style={{ color: colors.text, fontWeight: '800', fontSize: 17 }}>Teaching invitations</Text>
    {error ? <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{error}</Text> : null}
    {notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.successText }}>{notice}</Text> : null}
    {!data && !error ? <ActivityIndicator accessibilityLabel="Loading invitations" /> : null}
    {data && total === 0 ? <Text style={{ color: colors.secondaryText }}>No invitations right now.</Text> : null}
    {data?.transfers.map((transfer) => <View key={`transfer-${transfer.courseId}`} style={[card, { backgroundColor: colors.warningSurface }]}>
      <Text style={{ color: colors.text, fontWeight: '700' }}>Take over “{transfer.courseTitle}”</Text>
      <Text style={{ color: colors.secondaryText }}>{transfer.fromName} offered you this course{transfer.expiresAt ? ` · answer by ${formatDay(transfer.expiresAt)}` : ''}. {transfer.keepPreviousAsAssistant ? 'They stay on as an assistant.' : 'They leave the course.'}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <ELearningButton label="Accept…" isDisabled={busy !== null} onPress={() => setOffer(transfer)} />
        <ELearningButton label="Decline" variant="secondary" isDisabled={busy !== null}
          onPress={() => void act(`decline-${transfer.courseId}`, async () => { await courseStaffingService.respondToTransfer(transfer.courseId, false); return 'Hand-over declined.'; })} />
      </View>
    </View>)}
    {data?.invitations.map((invitation) => <View key={invitation.id} style={card}>
      <Text style={{ color: colors.text, fontWeight: '700' }}>Assist “{invitation.courseTitle}”</Text>
      <Text style={{ color: colors.secondaryText }}>{invitation.invitedByName} invited you to {invitation.cohortNames.join(', ') || 'their classes'}{invitation.expiresAt ? ` · answer by ${formatDay(invitation.expiresAt)}` : ''}. You would see those classes&apos; rosters and grade their work.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <ELearningButton label="Accept" busyLabel="Saving…" isBusy={busy === `accept-${invitation.id}`} isDisabled={busy !== null}
          onPress={() => void act(`accept-${invitation.id}`, async () => {
            const result = await courseStaffingService.respondToInvitation(invitation.courseId, true);
            if (result.status !== 'accepted') throw new Error('This invitation is no longer open.');
            return 'You are now an assistant.';
          }, invitation.courseId)} />
        <ELearningButton label="Decline" variant="secondary" isDisabled={busy !== null}
          onPress={() => void act(`decline-${invitation.id}`, async () => { await courseStaffingService.respondToInvitation(invitation.courseId, false); return 'Invitation declined.'; })} />
      </View>
    </View>)}

    <CustomModal visible={offer !== null} type="warning" title={`Become the instructor of “${offer?.courseTitle ?? ''}”?`}
      message="You become responsible for its content, learners, classes and grading. Its learners keep their enrollment and work."
      confirmText="Take over course" cancelText="Cancel" onCancel={() => setOffer(null)} onClose={() => setOffer(null)}
      onConfirm={() => {
        const current = offer;
        setOffer(null);
        if (current) {
          void act(`accept-${current.courseId}`, async () => {
            const result = await courseStaffingService.respondToTransfer(current.courseId, true);
            if (result.status !== 'accepted') throw new Error('This offer is no longer open.');
            return 'You are now the instructor.';
          }, current.courseId);
        }
      }} />
  </View>;
}
