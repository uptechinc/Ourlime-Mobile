import { useState, type ReactNode } from 'react';
import { toast } from 'sonner-native';
import CommunityReportModal from '@/components/communities/CommunityReportModal';
import { moderationService, type ReportReasonCategory } from '@/lib/services/ModerationService';
import type { ChildSafetyIntakeValues } from '@/lib/types/childSafety';

export type EHubReportTarget = {
  kind: 'ehub_product' | 'ehub_provider';
  id: string;
  title: string;
  ownerId?: string | null;
  description?: string | null;
  category?: string | null;
  imageUrl?: string | null;
};

/** Report an E-Hub product or provider (the website's report route writes the same report). */
export function useEHubReport(viewerId: string | null): { openReport: (target: EHubReportTarget) => void; reportModal: ReactNode } {
  const [target, setTarget] = useState<EHubReportTarget | null>(null);

  const openReport = (next: EHubReportTarget) => {
    if (!viewerId) { toast.error('Please sign in to report this listing'); return; }
    if (next.ownerId && next.ownerId === viewerId) { toast.error('You cannot report your own listing'); return; }
    setTarget(next);
  };

  const submit = async (category: ReportReasonCategory, reason: string, details: string, childSafety?: ChildSafetyIntakeValues) => {
    if (!target) return;
    const routePath = target.kind === 'ehub_product' ? `/ehub/products/${target.id}` : `/ehub/providers/${target.id}`;
    const reference = await moderationService.reportContent(target.kind, {
      targetId: target.id, reportedUserId: target.ownerId || undefined, reasonCategory: category, reason, description: details, routePath,
      listingSnapshot: { title: target.title, description: target.description ?? undefined, category: target.category ?? null, imageUrl: target.imageUrl ?? null },
      immediateDanger: childSafety?.immediateDanger, goodFaithAcknowledged: childSafety?.goodFaithAcknowledged, allowContact: childSafety?.allowContact,
    });
    setTarget(null);
    toast.success(category === 'child_safety' ? `Restricted report received. Keep confirmation reference ${reference}.` : 'Your report was sent to Ourlime moderation.');
  };

  const reportModal = (
    <CommunityReportModal
      visible={Boolean(target)}
      title={target?.kind === 'ehub_product' ? 'Report product' : 'Report provider'}
      subjectLabel={target?.title ?? ''}
      childSafetyTarget={target ? { type: 'marketplace_listing', id: target.id, ownerUserId: target.ownerId || undefined, routePath: target.kind === 'ehub_product' ? `/ehub/products/${target.id}` : `/ehub/providers/${target.id}` } : undefined}
      onClose={() => setTarget(null)}
      onSubmit={submit}
    />
  );

  return { openReport, reportModal };
}
