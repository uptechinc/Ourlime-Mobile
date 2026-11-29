/** Asking another member for consent to link their Community discussion as the source of a project task. */
export type CommunitySourceConsentStatus = 'pending' | 'accepted' | 'declined' | 'withdrawn' | 'expired' | 'revoked';

type CommunitySourceRequestBase = {
  id: string;
  status: CommunitySourceConsentStatus;
  /** The requester's own task wording; the author's discussion text is never copied into the project. */
  title: string;
  description: string;
  createdAt: number | null;
  decidedAt: number | null;
};

/** A request someone sent to you about your discussion. The project stays private: only the requester is named. */
export type CommunitySourceIncomingRequest = CommunitySourceRequestBase & { direction: 'incoming'; requesterName: string; postExcerpt: string };
/** A request you sent. The task link appears once the author accepts. */
export type CommunitySourceOutgoingRequest = CommunitySourceRequestBase & { direction: 'outgoing'; projectId: string | null; taskId: string | null };
export type CommunitySourceRequest = CommunitySourceIncomingRequest | CommunitySourceOutgoingRequest;

export type CommunitySourceRequestList = { incoming: CommunitySourceIncomingRequest[]; outgoing: CommunitySourceOutgoingRequest[] };

export type CommunitySourceConsentInput = { communityId: string } & (
  | { action: 'request_source'; postId: string; projectId: string; title: string; description: string; operationId: string; consent: true }
  | { action: 'list_source_requests' }
  | { action: 'respond_source'; consentId: string; accept: boolean; consent?: true }
  | { action: 'revoke_source'; consentId: string }
  | { action: 'withdraw_source'; consentId: string }
);

export type CommunitySourceDecision = { consentId: string; status: CommunitySourceConsentStatus };
export type CommunitySourceConsentResult = CommunitySourceRequestList | CommunitySourceDecision | { changed: boolean };

export const COMMUNITY_SOURCE_CONSENT_ACTIONS = ['request_source', 'list_source_requests', 'respond_source', 'revoke_source', 'withdraw_source'] as const;
