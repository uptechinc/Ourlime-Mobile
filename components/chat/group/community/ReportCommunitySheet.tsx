import { toast } from 'sonner-native';
import CommunityReportModal from '@/components/communities/CommunityReportModal';
import { CHILD_SAFETY_REASON_CATEGORY, moderationService, type ReportReasonCategory } from '@/lib/services/ModerationService';
import type { ChildSafetyIntakeValues } from '@/lib/types/childSafety';

type ReportCommunitySheetProps = { visible: boolean; communityId: string; title: string; onClose: () => void };

/** The Community page's report form, also from the Community's chats. */
export default function ReportCommunitySheet({ visible, communityId, title, onClose }: ReportCommunitySheetProps) {
  const routePath = `/communities/${communityId}`;
  const submit = async (reasonCategory: ReportReasonCategory, reason: string, description: string, childSafety?: ChildSafetyIntakeValues): Promise<void> => {
    const report = { targetId: communityId, reasonCategory, reason, description, routePath };
    if (reasonCategory === CHILD_SAFETY_REASON_CATEGORY) {
      const reference = await moderationService.reportContent('community', { ...report, immediateDanger: childSafety?.immediateDanger, goodFaithAcknowledged: childSafety?.goodFaithAcknowledged, allowContact: childSafety?.allowContact });
      toast.success(`Restricted report received. Keep confirmation reference ${reference}.`);
    } else {
      await moderationService.reportCommunity(report);
      toast.success('Report sent');
    }
    onClose();
  };
  return (
    <CommunityReportModal
      visible={visible} title="Report Community" subjectLabel={title} childSafetyTarget={{ type: 'community', id: communityId, parentId: communityId, routePath }}
      onClose={onClose} onSubmit={submit}
    />
  );
}
