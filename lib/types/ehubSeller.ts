// Mirrors the website's Seller Center types (lib/types/ehubSeller.ts), as returned by the ehubApi function's
// /api/ehub/seller routes. Keep the agreement versions in step with the website: the server rejects a store save
// that does not accept the current version.
import type { EHubCatalogProduct } from '@/lib/types/ehubDiscovery';
import type { EHubListingReviewStatus } from '@/lib/utils/ehubRegulatedCategories';
import type { EHubStoreAction, EHubStoreMemberRole, EHubStoreRole } from '@/lib/utils/ehubStoreRoles';

export const EHUB_SELLER_AGREEMENT_VERSION = '2026-10-03';
export const EHUB_PROVIDER_DECLARATION_VERSION = '2026-10-03';

/** Most storefronts one owner can run under their business account (the server enforces it too). */
export const EHUB_MAX_STORES_PER_OWNER = 10;
/** Most businesses one member can own; each storefront belongs to one of them (the oldest is their primary business). */
export const EHUB_MAX_BUSINESSES_PER_OWNER = 5;
/** One of the owner's active businesses, for choosing which one a new storefront belongs to. */
export type EHubOwnedBusiness = { id: string; name: string };
/** Stands for a storefront that is still being set up and has no id yet ("New storefront"). */
export const EHUB_NEW_STORE_ID = 'new';

/** Most people (invited or active) who may manage one storefront besides its owner (the server enforces it). */
export const EHUB_MAX_MANAGERS_PER_STORE = 10;
/**
 * What a storefront manager may do. listing.publish: create, edit, publish and hide the storefront's products and
 * keep their own product drafts for it. Never the storefront's settings, agreements, deletion or its managers.
 */
export const EHUB_STORE_MANAGER_PERMISSIONS = ['listing.publish', 'listing.delete', 'enquiry.read'] as const;
export type EHubStoreManagerPermission = (typeof EHUB_STORE_MANAGER_PERMISSIONS)[number];
/**
 * Extra permissions an owner may grant one manager under delegation policy v2 (EHUB_MANAGER_POLICY_V2; never by
 * default). listing.delete: delete the storefront's products. enquiry.read: read, not reply to, its enquiries.
 */
export const EHUB_STORE_MANAGER_OPTIONAL_PERMISSIONS = ['listing.delete', 'enquiry.read'] as const satisfies readonly EHubStoreManagerPermission[];
export type EHubStoreManagerStatus = 'invited' | 'active';
/** set_permissions and accept_agreement exist only under delegation policy v2. */
export type EHubStoreManagerAction = 'invite' | 'accept' | 'decline' | 'revoke' | 'leave' | 'set_permissions' | 'accept_agreement' | 'set_role';
/** Whose Seller Center this is: the storefront's owner, or a member managing it for the owner. */
export type EHubSellerRole = 'owner' | 'manager';

/**
 * active: public. paused (owner): hidden from E-Hub and closed to orders until resumed; listings can still be edited.
 * archived (owner): the same, and read only until restored. suspended: taken down by Ourlime staff.
 */
export type EHubStoreStatus = 'active' | 'suspended' | 'paused' | 'archived';
export type EHubOwnerStoreStatus = 'active' | 'paused' | 'archived';
export type EHubStoreStatusRequest = { storeId: string; status: EHubOwnerStoreStatus };
export type EHubPublicationState = 'published' | 'hidden';
export type EHubDraftType = 'storefront' | 'product';
export type EHubDraftStatus = 'active' | 'deleted';
export type EHubDraftAction = 'delete' | 'restore';
export type EHubImageScope = 'storefront' | 'product';

export type EHubStoreDraftPayload = {
  storeName: string;
  description: string;
  logoUrl: string;
  coverUrl: string;
  businessHours: string;
  sellerPolicies: string;
  returnPolicy: string;
  categories: string[];
  services: string[];
  serviceAreas: string[];
};

export const EHUB_PRODUCT_CONDITIONS = [
  { value: 'new', label: 'New' },
  { value: 'like-new', label: 'Like new' },
  { value: 'good', label: 'Good' },
  { value: 'fair', label: 'Fair' },
  { value: 'for-parts', label: 'For parts' },
] as const;

export type EHubProductCondition = (typeof EHUB_PRODUCT_CONDITIONS)[number]['value'];

export function getEHubProductConditionLabel(value: unknown): string | undefined {
  return EHUB_PRODUCT_CONDITIONS.find((condition) => condition.value === value)?.label;
}

export type EHubProductDraftPayload = {
  productId: string | null;
  condition?: EHubProductCondition | null;
  title: string;
  description: string;
  category: string;
  imageUrl: string;
  imageUrls: string[];
  price: number;
  salePrice: number | null;
  inventory: number;
  brand: string;
  sku: string;
  variants: string[];
  sizes: string[];
  colours: string[];
  deliveryAvailable: boolean;
  pickupAvailable: boolean;
  warrantyInformation: string;
};

export type EHubDraft = {
  id: string;
  ownerId: string;
  /** The storefront the draft belongs to; EHUB_NEW_STORE_ID while it is being set up, null for drafts of the first storefront saved before owners could run several. */
  storeId: string | null;
  type: EHubDraftType;
  title: string;
  payload: EHubStoreDraftPayload | EHubProductDraftPayload;
  completion: number;
  status: EHubDraftStatus;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  recoverUntil: string | null;
};

export type EHubStore = {
  id: string;
  ownerId: string;
  businessId: string;
  /** The id of the storefront's public page (/ehub/providers/{providerId}). */
  providerId: string;
  storeName: string;
  description: string;
  logoUrl: string | null;
  coverUrl: string | null;
  location: string;
  businessHours: string;
  categories: string[];
  services: string[];
  serviceAreas: string[];
  sellerPolicies: string;
  returnPolicy: string;
  status: EHubStoreStatus;
  isVerified: boolean;
  sellerAgreementVersion: string;
  providerDeclarationVersion: string | null;
};

/** A product in the owner's own catalog, published or hidden: the public product plus its owner. */
export type EHubSellerProduct = EHubCatalogProduct & { ownerId: string; listingReview?: EHubListingReview | null };

/** A regulated listing's staff review, as its seller sees it (older servers send none). */
export type EHubListingReview = {
  status: EHubListingReviewStatus;
  regulatedCategory: string;
  reason: string | null;
  requestedAt: string | null;
  reviewedAt: string | null;
};

/** One listing in the administrators' review queue (/api/admin/ehub/listing-reviews). */
export type EHubAdminListingReviewItem = {
  productId: string;
  title: string;
  description: string;
  category: string;
  regulatedCategory: string;
  imageUrl: string | null;
  price: number;
  currency: 'TTD';
  storeId: string;
  storeName: string;
  ownerId: string;
  ownerName: string;
  status: EHubListingReviewStatus;
  reason: string | null;
  requestedAt: string | null;
  reviewedAt: string | null;
};
export type EHubAdminListingReviewPage = { items: EHubAdminListingReviewItem[]; nextCursor: string | null };
export type EHubAdminListingReviewDecision = { productId: string; decision: 'approve' | 'reject'; reason?: string };

export type EHubSellerWorkspace = {
  eligibility: {
    isAuthenticated: true;
    isIdentityVerified: boolean;
    isRestricted: boolean;
    hasBusiness: boolean;
    reason: string | null;
  };
  /** Every storefront the owner runs under their business account, first one first. */
  stores: EHubStoreSummary[];
  /** The storefront shown: a store id, EHUB_NEW_STORE_ID while a new one is being set up, or null when there is none yet. */
  selectedStoreId: string | null;
  store: EHubStore | null;
  products: EHubSellerProduct[];
  drafts: EHubDraft[];
  /** 'manager' when the selected storefront belongs to someone else (older servers send none: the owner). */
  role?: EHubSellerRole;
  /** What a manager may do in the selected storefront; empty for its owner. */
  permissions?: EHubStoreManagerPermission[];
  /** Storefronts this member manages or is invited to manage for other owners. */
  managedStores?: EHubManagedStore[];
  /** Delegation policy v2 only: true while this manager must accept the current seller agreement before acting. */
  managerAgreementRequired?: boolean;
  /** The owner's active businesses, primary first (older servers and managers: none). */
  businesses?: EHubOwnedBusiness[];
  /** The caller's role in the selected storefront (older servers send none: owner or manager from role). */
  storeRole?: EHubStoreRole;
  /** What the caller may do in the selected storefront (lib/utils/ehubStoreRoles.ts); older servers send none. */
  allowedActions?: EHubStoreAction[];
};

export type EHubStoreSummary = {
  id: string;
  providerId: string;
  storeName: string;
  logoUrl: string | null;
  status: EHubStoreStatus;
};

export type EHubDraftInput = {
  draftId?: string;
  storeId?: string;
  type: EHubDraftType;
  title: string;
  payload: EHubStoreDraftPayload | EHubProductDraftPayload;
  completion: number;
  clientUpdatedAt: number;
};

/** businessId: a new storefront's business when the owner has several; left out, their primary business. */
export type EHubStoreInput = EHubStoreDraftPayload & { storeId?: string; businessId?: string; sellerAgreementAccepted: boolean; providerDeclarationAccepted: boolean };
export type EHubProductInput = EHubProductDraftPayload & { storeId?: string; publicationState: EHubPublicationState };

/** A member invited to manage, or managing, one storefront, as its owner sees them. */
export type EHubStoreManager = {
  storeId: string;
  managerId: string;
  displayName: string;
  userName: string | null;
  /** Older servers send none: a manager. */
  role?: EHubStoreMemberRole;
  permissions: EHubStoreManagerPermission[];
  status: EHubStoreManagerStatus;
  invitedAt: string;
  acceptedAt: string | null;
  /** Delegation policy v2 only: whether this manager accepted the current seller agreement themselves. */
  agreementAccepted?: boolean;
};

/** A storefront the member manages, or is invited to manage, for its owner. */
export type EHubManagedStore = {
  storeId: string;
  storeName: string;
  logoUrl: string | null;
  ownerName: string;
  role?: EHubStoreMemberRole;
  permissions: EHubStoreManagerPermission[];
  status: EHubStoreManagerStatus;
  invitedAt: string;
  acceptedAt: string | null;
  /** Delegation policy v2 only: whether the member accepted the current seller agreement for this storefront. */
  agreementAccepted?: boolean;
};

export type EHubStoreManagerRequest = {
  action: EHubStoreManagerAction;
  storeId: string;
  userName?: string;
  managerId?: string;
  /** invite and set_role: manager (default) or staff. */
  role?: EHubStoreMemberRole;
  /** set_permissions (policy v2): the optional permissions to hold; listing.publish is always kept. */
  permissions?: EHubStoreManagerPermission[];
  /** accept and accept_agreement under policy v2: the manager accepts the current seller agreement themselves. */
  sellerAgreementAccepted?: boolean;
};

/** Delegation policy v2, enquiry.read: one of the storefront's enquiries as a manager may read it (no contact details). */
export type EHubManagedEnquiry = { id: string; senderName: string; type: string; message: string; status: string; createdAt: string; repliedAt: string | null };

/** After a change: the storefront's managers (for its owner; empty otherwise) and the caller's managed storefronts. */
export type EHubStoreManagerResult = { managers: EHubStoreManager[]; managedStores: EHubManagedStore[] };

// ── Storefront ownership transfer (EHUB_STOREFRONT_TRANSFER) ───────────────────────────────────────────────────────

/** A transfer that is not completed within this many days of being started expires. */
export const EHUB_TRANSFER_EXPIRY_DAYS = 14;
/** Most listings a business can hold and still move in one atomic transfer; larger catalogs need support. */
export const EHUB_TRANSFER_MAX_PRODUCTS = 200;
/**
 * awaiting_recipient: started by the owner. awaiting_admin: the recipient accepted. completed: an administrator
 * approved and ownership moved. declined (recipient), cancelled (owner), rejected (administrator) and expired end it.
 */
export type EHubTransferStatus = 'awaiting_recipient' | 'awaiting_admin' | 'completed' | 'declined' | 'cancelled' | 'rejected' | 'expired';
export type EHubTransferAction = 'start' | 'cancel' | 'accept' | 'decline';

/** A transfer of a whole E-Hub business (its business account and every storefront) to another member. */
export type EHubStorefrontTransfer = {
  id: string;
  businessId: string;
  businessName: string;
  storeNames: string[];
  fromName: string;
  toName: string;
  toUserName: string | null;
  status: EHubTransferStatus;
  createdAt: string;
  expiresAt: string;
  recipientAcceptedAt: string | null;
  decidedAt: string | null;
  /** The administrator's note when they rejected the transfer. */
  decisionNote: string | null;
  /** Whether the recipient must also accept the Provider Declaration (a storefront offers services). */
  needsProviderDeclaration: boolean;
  /**
   * Where the storefronts go once accepted: one of the recipient's own businesses (its name is shown), or null when
   * the business moves across as a new business of theirs. Unset until the recipient accepts.
   */
  targetBusinessId?: string | null;
  targetBusinessName?: string | null;
};

export type EHubTransferRequest = {
  action: EHubTransferAction;
  /** start: the recipient's Ourlime username. */
  userName?: string;
  /** start: which of the owner's businesses moves (left out: their primary business). */
  businessId?: string;
  /** accept: one of the recipient's active businesses to receive the storefronts; left out or null, a new business. */
  targetBusinessId?: string | null;
  /** cancel, accept, decline: the transfer. */
  transferId?: string;
  /** accept: the recipient accepts the current seller agreement (and declaration when needed). */
  sellerAgreementAccepted?: boolean;
  providerDeclarationAccepted?: boolean;
};

/** The caller's latest transfer as an owner, and the transfers offered to them. */
export type EHubTransferOverview = {
  outgoing: EHubStorefrontTransfer | null;
  incoming: EHubStorefrontTransfer[];
  /** The caller's active businesses, primary first: what an owner can transfer and where a recipient can receive. */
  businesses?: EHubOwnedBusiness[];
  /** Whether the caller may still take on a new business (fewer than EHUB_MAX_BUSINESSES_PER_OWNER). */
  canAddBusiness?: boolean;
};

/** An administrator's view: the parties' ids and the current reasons the transfer cannot complete. */
export type EHubAdminTransfer = EHubStorefrontTransfer & { fromUserId: string; toUserId: string; blockers: string[] };
export type EHubAdminTransferDecision = { transferId: string; decision: 'approve' | 'reject'; note?: string };

// ── Organisational credentials (EHUB_ORG_CREDENTIALS) ──────────────────────────────────────────────────────────────

/** The credentials a business may submit. scope is the public explanation of what Ourlime checked and what it does not mean. */
export const EHUB_CREDENTIAL_TYPES = [
  {
    value: 'business_registration', label: 'Business registration',
    scope: 'Ourlime looked at a business registration document in this business’s name. It does not show that the business is licensed, insured, safe or good at what it does.',
  },
  {
    value: 'professional_licence', label: 'Professional licence',
    scope: 'Ourlime looked at a professional licence document for this business. It does not guarantee the quality or safety of any work, and the licence may have conditions Ourlime did not check.',
  },
  {
    value: 'insurance', label: 'Insurance certificate',
    scope: 'Ourlime looked at an insurance certificate for this business. It does not show what the policy covers or that a claim would be paid.',
  },
] as const;
export type EHubCredentialType = (typeof EHUB_CREDENTIAL_TYPES)[number]['value'];
/** Stored status. 'expired' is never stored: it is worked out from the expiry date whenever a credential is read. */
export type EHubCredentialStatus = 'pending' | 'approved' | 'rejected' | 'appealed' | 'withdrawn';
export type EHubCredentialDisplayStatus = EHubCredentialStatus | 'expired';
/** Without an expiry date, a check lasts this many days from approval. */
export const EHUB_CREDENTIAL_DEFAULT_VALIDITY_DAYS = 365;
export const EHUB_CREDENTIAL_EVIDENCE_MAX_BYTES = 10 * 1024 * 1024;
export const EHUB_CREDENTIAL_EVIDENCE_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export type EHubCredentialEvidenceType = (typeof EHUB_CREDENTIAL_EVIDENCE_TYPES)[number];
/** Most credentials (of any status except withdrawn) one business keeps on file. */
export const EHUB_MAX_CREDENTIALS_PER_BUSINESS = 15;

export type EHubCredentialAppeal = {
  message: string;
  createdAt: string;
  status: 'open' | 'upheld' | 'accepted';
  resolvedAt: string | null;
  note: string | null;
};

/** A credential as its business owner sees it. The reference number is shown masked. */
export type EHubCredential = {
  id: string;
  type: EHubCredentialType;
  typeLabel: string;
  issuer: string;
  referenceNumberMasked: string;
  issuedOn: string | null;
  expiresOn: string | null;
  status: EHubCredentialDisplayStatus;
  submittedAt: string;
  reviewedAt: string | null;
  /** When the check stops being shown: the expiry date, or a year after approval without one. */
  checkExpiresAt: string | null;
  rejectionReason: string | null;
  appeal: EHubCredentialAppeal | null;
  canAppeal: boolean;
  evidenceName: string;
  /** Set once the evidence file was deleted after its retention period (EHUB_RETENTION); absent otherwise. */
  evidenceDeletedAt?: string;
};

/** An administrator's view, with the full reference number and the parties. */
export type EHubAdminCredential = EHubCredential & { businessId: string; businessName: string; ownerId: string; ownerName: string; referenceNumber: string };

/** What anyone may see: only approved, unexpired checks. Never "verified business" and never a guarantee. */
export type EHubPublicCredential = {
  type: EHubCredentialType;
  /** e.g. "Business registration checked by Ourlime on 12 Nov 2026". */
  label: string;
  scope: string;
  checkedAt: string;
  expiresAt: string | null;
};

export type EHubCredentialRequest =
  | { action: 'submit'; type: EHubCredentialType; issuer: string; referenceNumber: string; issuedOn?: string | null; expiresOn?: string | null; evidencePath: string; evidenceName: string }
  | { action: 'withdraw'; credentialId: string }
  | { action: 'appeal'; credentialId: string; message: string };

export type EHubAdminCredentialDecision = {
  credentialId: string;
  /** approve / reject a pending credential; accept_appeal / uphold an appealed rejection. */
  decision: 'approve' | 'reject' | 'accept_appeal' | 'uphold';
  /** Required to reject; optional otherwise. Shown to the owner. */
  reason?: string;
};
