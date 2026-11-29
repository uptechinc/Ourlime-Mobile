export type CommunityProjectProposalStatus = 'pending' | 'approved' | 'declined' | 'withdrawn';
export type CommunityProjectProposal = {
  id: string;
  title: string;
  description: string;
  status: CommunityProjectProposalStatus;
  projectId: string | null;
  reason: string | null;
  hasDiscussionSource?: boolean;
};
export type CommunityProjectProposalList = {
  enabled: boolean;
  canDecide: boolean;
  own: CommunityProjectProposal[];
  pending: CommunityProjectProposal[];
};
export type CommunityProjectProposalInput =
  | { action: 'list'; communityId: string; includeWithdrawn?: boolean }
  | { action: 'set_enabled'; communityId: string; enabled: boolean }
  | { action: 'submit'; communityId: string; operationId: string; title: string; description: string; consent: true; sourcePostId?: string }
  | { action: 'withdraw'; communityId: string; proposalId: string }
  | { action: 'decide'; communityId: string; proposalId: string; approve: boolean; reason?: string };
