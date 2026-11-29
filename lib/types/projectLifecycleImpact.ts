/**
 * eProjects Round 3 (flagged) lifecycle and impact features as clients see them. Server contracts:
 * functions/src/ProjectLifecycleImpactService.ts, ProjectCancellationApprovalService.ts, ProjectImpactPublicationService.ts.
 * Mirrored in Ourlime-Mobile/lib/types/projectLifecycleImpact.ts (keep the two files identical).
 */
export type ProjectRound3Features = { cancellationApprovals: boolean; learningContext: boolean; impactPublication: boolean; knowledgeReuse: boolean };

export type CancellationRequestStatus = 'pending' | 'approved' | 'declined' | 'withdrawn' | 'expired';
export type CancellationRequestView = {
  requestId: string; status: CancellationRequestStatus; reason: string; fromStatus: string; requestedAt: string; expiresAt: string;
  communityId: string; communityName: string; decidedAt: string; decisionNote: string; closedReason: string; requestedByYou: boolean;
};
export type CancellationState = { required: boolean; communityName: string; request: CancellationRequestView | null };
export type CommunityCancellationCard = { projectId: string; projectName: string; requestId: string; reason: string; requestedAt: string; expiresAt: string; requesterName: string };

export type LearningContextView = { courseId: string; courseTitle: string; assignmentTitle: string };

export type ImpactBlocker = 'not-completed' | 'no-outcome' | 'no-summary' | 'contributors-waiting' | 'learning-project';
export type ImpactShareStatus = 'pending' | 'active' | 'declined' | 'ended';
export type ImpactShareState = { status: ImpactShareStatus; communityName: string; canRequest: boolean };
export type PublicImpactRecord = {
  projectId: string; title: string; summary: string; results: string; contributorNames: string[]; acceptedDeliverableCount: number; completedAt: string; publishedAt: string;
};
export type ImpactPreview = Omit<PublicImpactRecord, 'publishedAt'>;
export type ImpactPublicationState = {
  published: boolean; publishedAt: string; blockers: ImpactBlocker[]; outcomeId: string; creditRevision: number; preview: ImpactPreview | null; share: ImpactShareState | null;
};
export type CommunityImpactCard = PublicImpactRecord & { status: ImpactShareStatus };

export type LifecycleImpactState = {
  features: ProjectRound3Features;
  cancellation: CancellationState | null;
  learningContext: LearningContextView | null;
  publication: ImpactPublicationState | null;
};
