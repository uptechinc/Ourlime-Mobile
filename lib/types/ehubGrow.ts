/**
 * eHub Grow (Round 3, behind EHUB_GROW_SHOWCASES) and the seller data export (behind EHUB_RETENTION).
 * Shared by the website, the app gateway copy (functions/src/web/lib/types/ehubGrow.ts) and the app
 * (Ourlime-Mobile/lib/types/ehubGrow.ts); keep the three identical.
 */

/** Active (pending or approved) showcases one storefront may hold at a time. */
export const EHUB_MAX_ACTIVE_SHOWCASES_PER_STORE = 5;
/** Pending showcase requests one Community may hold at a time. */
export const EHUB_MAX_PENDING_SHOWCASES_PER_COMMUNITY = 20;
/** Community admins (besides the owner) notified about a new showcase request. */
export const EHUB_SHOWCASE_NOTIFIED_ADMINS = 10;
/** Days before a storefront may ask the same Community again after a decline or a removal by the Community. */
export const EHUB_SHOWCASE_REQUEST_COOLDOWN_DAYS = 30;
/** Storefronts one member may follow. */
export const EHUB_MAX_FOLLOWED_STORES = 200;
/** Follow, unfollow and showcase actions one member may take per hour. */
export const EHUB_GROW_ACTIONS_PER_HOUR = 60;
/** eLearning credentials one storefront may link. */
export const EHUB_MAX_LINKED_CREDENTIALS = 5;
/** Minutes between two seller data exports by the same member. */
export const EHUB_SELLER_EXPORT_INTERVAL_MINUTES = 10;
/** Rows kept per export section; a section with more is marked truncated. */
export const EHUB_SELLER_EXPORT_ROW_CAP = 500;

export type EHubShowcaseStatus = 'pending' | 'approved' | 'declined' | 'removed';

/** A Community-approved showcase as the public provider profile shows it (public Communities only). */
export type EHubPublicShowcase = {
  communityId: string;
  communityName: string;
  /** The Community page slug (uniqueName) when it has one, otherwise its id. */
  communityPath: string;
  communityImageUrl: string | null;
  approvedAt: string;
};

/** A linked eLearning credential, shown only while the holder keeps it on their profile and it stays valid. */
export type EHubLinkedCredential = {
  code: string;
  courseTitle: string;
  issuerName: string;
  label: string;
  accredited: boolean;
  completedAt: string | null;
  verificationPath: string;
};

/** GET /api/ehub/grow?providerId= — what a provider profile shows. */
export type EHubProviderGrow = {
  providerId: string;
  showcases: EHubPublicShowcase[];
  credentials: EHubLinkedCredential[];
  /** null when the viewer is signed out or is the storefront's owner. */
  following: boolean | null;
  isOwner: boolean;
};

export type EHubFollowedStore = {
  storeId: string;
  providerId: string;
  storeName: string;
  logoUrl: string | null;
  followedAt: string;
  /** false when the storefront is suspended or gone; it can still be unfollowed. */
  available: boolean;
};

export type EHubFollowRequest = { action: 'follow' | 'unfollow'; providerId?: string; storeId?: string };
export type EHubFollowResult = { storeId: string; following: boolean };

/** One of the owner's showcases as Seller Center shows it (any status, private Communities included). */
export type EHubOwnShowcase = {
  id: string;
  communityId: string;
  communityName: string;
  communityIsPrivate: boolean;
  status: EHubShowcaseStatus;
  requestedAt: string;
  decidedAt: string | null;
  removedBy: 'owner' | 'community' | null;
  /** When a declined or Community-removed showcase may be requested again. */
  canRequestAgainAt: string | null;
};

/** A Community the owner belongs to and may ask to showcase in. */
export type EHubShowcaseCommunityOption = {
  communityId: string;
  communityName: string;
  isPrivate: boolean;
};

export type EHubCredentialOption = EHubLinkedCredential & { linked: boolean };

/** GET /api/ehub/grow/seller?storeId= — the owner's Grow panel. */
export type EHubSellerGrow = {
  storeId: string;
  /** Aggregate only: the owner never sees who follows. */
  followerCount: number;
  showcases: EHubOwnShowcase[];
  communities: EHubShowcaseCommunityOption[];
  credentials: EHubCredentialOption[];
};

export type EHubSellerGrowRequest =
  | { action: 'request_showcase'; storeId: string; communityId: string }
  | { action: 'remove_showcase'; storeId: string; communityId: string }
  | { action: 'set_credentials'; storeId: string; codes: string[] };

/** A showcase request or approved showcase as a Community admin reviews it. */
export type EHubCommunityShowcase = {
  id: string;
  storeId: string;
  providerId: string;
  storeName: string;
  logoUrl: string | null;
  status: 'pending' | 'approved';
  requestedAt: string;
  decidedAt: string | null;
};

export type EHubCommunityShowcaseGroup = {
  communityId: string;
  communityName: string;
  isPrivate: boolean;
  pending: EHubCommunityShowcase[];
  approved: EHubCommunityShowcase[];
};

/** GET /api/ehub/grow/showcases — the Communities the caller owns or administers, with their showcases. */
export type EHubShowcaseReview = { communities: EHubCommunityShowcaseGroup[] };

/** GET /api/ehub/grow/showcases?communityId= — the approved showcases of one Community, for its members. */
export type EHubCommunityShowcaseList = { communityId: string; showcases: Omit<EHubCommunityShowcase, 'status'>[] };

export type EHubShowcaseDecisionRequest = { showcaseId: string; action: 'approve' | 'decline' | 'remove' };

// ── Seller data export ──

export type EHubExportSection<TRow> = { rows: TRow[]; truncated: boolean };

export type EHubSellerExport = {
  exportedAt: string;
  ownerId: string;
  formatVersion: 1;
  storefronts: EHubExportSection<Record<string, unknown>>;
  products: EHubExportSection<Record<string, unknown>>;
  drafts: EHubExportSection<Record<string, unknown>>;
  enquiriesReceived: EHubExportSection<Record<string, unknown>>;
  quotesReceived: EHubExportSection<Record<string, unknown>>;
  managers: EHubExportSection<Record<string, unknown>>;
  auditLog: EHubExportSection<Record<string, unknown>>;
  ratingsReceived: EHubExportSection<Record<string, unknown>>;
  /** The products section as CSV (UTF-8, with a header row), for spreadsheets. */
  productsCsv: string;
};
