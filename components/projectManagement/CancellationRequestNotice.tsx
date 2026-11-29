import { useState } from 'react';
import { Text, View } from 'react-native';
import { Clock, XCircle } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { ProjectButton } from '@/components/projectManagement/ProjectUiParts';
import { ProjectEditSheet } from '@/components/projectManagement/ProjectFormParts';
import { useProjectLifecycleImpact } from '@/lib/hooks/useProjectLifecycleImpact';
import { projectLifecycleImpactService } from '@/lib/services/ProjectLifecycleImpactService';
import { cancellationClosedCopy, daysLeft } from '@/lib/services/ProjectLifecycleImpactRules';
import type { ProjectStatus } from '@/lib/types/project';

/**
 * Round 3 (EPROJECTS_CANCELLATION_APPROVALS): the project's cancellation request, for every member, with Withdraw for
 * owners and admins. Renders nothing when the feature is off or there is no request (same rules as the website).
 */
export default function CancellationRequestNotice({ projectId, status, canManage }: { projectId: string; status: ProjectStatus; canManage: boolean }) {
  const { colors } = useAppTheme();
  const { state } = useProjectLifecycleImpact(projectId, status);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = state?.cancellation?.request ?? null;
  if (!state?.features.cancellationApprovals || !request || status === 'cancelled') return null;
  const community = request.communityName || 'the Community';

  const withdraw = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await projectLifecycleImpactService.withdrawCancellation(projectId, request.requestId);
      toast.success('Cancellation request withdrawn');
      setConfirming(false);
    } catch (failure: unknown) {
      console.error('[CancellationRequestNotice.withdraw] Error:', failure);
      setError(failure instanceof Error ? failure.message : 'The request could not be withdrawn. Try again.');
    } finally {
      setBusy(false);
    }
  };

  if (request.status !== 'pending') {
    const title = request.status === 'declined' ? `${community} declined the cancellation request` : 'The cancellation request ended';
    const detail = request.status === 'declined' ? (request.decisionNote ? `Their note: ${request.decisionNote}` : 'The project stays as it is.') : cancellationClosedCopy(request.closedReason);
    return (
      <View accessible accessibilityRole="summary" accessibilityLabel={`${title}. ${detail}`} style={{ flexDirection: 'row', gap: 10, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.control, padding: 14 }}>
        <XCircle size={20} color={colors.secondaryText} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: colors.text, fontSize: 14, fontWeight: '900' }}>{title}</Text>
          <Text style={{ color: colors.secondaryText, fontSize: 13, lineHeight: 18 }}>{detail}</Text>
        </View>
      </View>
    );
  }

  const left = daysLeft(request.expiresAt);
  const detail = `${request.requestedByYou ? 'You asked. ' : ''}The project stays as it is until the Community's owner or an admin answers. ${left > 0 ? `Expires in ${left} ${left === 1 ? 'day' : 'days'}.` : 'Expires today.'}`;
  return (
    <View style={{ gap: 10, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.warningSurface, padding: 14 }}>
      <View accessible accessibilityRole="summary" accessibilityLabel={`Cancellation waiting for ${community}. Reason: ${request.reason}. ${detail}`} style={{ flexDirection: 'row', gap: 10 }}>
        <Clock size={20} color={colors.warningText} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: colors.warningText, fontSize: 14, fontWeight: '900' }}>Cancellation waiting for {community}</Text>
          <Text style={{ color: colors.warningText, fontSize: 13, lineHeight: 18 }}>Reason: {request.reason}</Text>
          <Text style={{ color: colors.warningText, fontSize: 12, opacity: 0.9 }}>{detail}</Text>
        </View>
      </View>
      {canManage ? <ProjectButton isCompact variant="secondary" label="Withdraw request" onPress={() => { setError(''); setConfirming(true); }} /> : null}
      <ProjectEditSheet visible={confirming} title="Withdraw the cancellation request?" subtitle={`${community} will no longer be asked. The project stays as it is, and you can ask again later.`} saveLabel="Withdraw" cancelLabel="Keep request" isSaving={busy} error={error} onSave={() => void withdraw()} onClose={() => { if (!busy) setConfirming(false); }}>
        <View />
      </ProjectEditSheet>
    </View>
  );
}
