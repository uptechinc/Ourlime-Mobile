/**
 * Server-enforced eHub feature flags (Round 3, owner-approval defaults). Every flag is OFF unless the server
 * environment sets it to exactly 'enabled'. Set the same value for the website (Next.js) and Firebase Functions,
 * because the app's ehubApi gateway and the callables run there. Clients learn the current state from
 * GET /api/ehub/features (web route and gateway) and hide or explain a feature that is off; the server refuses
 * the feature's actions regardless of what a client sends.
 */
export const EHUB_FEATURE_FLAGS = {
  /** Storefront ownership transfer: owner starts, recipient accepts, an administrator approves. */
  storefrontTransfer: 'EHUB_STOREFRONT_TRANSFER',
  /** Delegated-manager extras: managers sign the seller agreement, may delete products, may read enquiries. */
  managerPolicyV2: 'EHUB_MANAGER_POLICY_V2',
  /** Organisational credentials with private evidence, admin review, expiry and appeals. */
  organisationCredentials: 'EHUB_ORG_CREDENTIALS',
  /** Buyer audience picker and provider "Open requests" (server actions also need EHUB_DISCOVERABLE_QUOTES). */
  discoverableQuotes: 'EHUB_DISCOVERABLE_QUOTES',
  /** Missed-appointment resolution on top of the private two-party outcomes. */
  missedAppointmentResolution: 'EHUB_MISSED_APPOINTMENT_RESOLUTION',
  /** Rating category controls and minimum-count averages. */
  ratingCategoryControls: 'EHUB_RATING_CATEGORY_CONTROLS',
  /** Seller-entered categories become discoverable after administrator approval. */
  sellerCategoryDiscovery: 'EHUB_SELLER_CATEGORY_DISCOVERY',
  /** Indexed combined provider filters on store projections, service taxonomy IDs and service areas. */
  providerProjections: 'EHUB_PROVIDER_PROJECTIONS',
  /** Coarse, participant-free availability on provider profiles. */
  coarseAvailability: 'EHUB_COARSE_AVAILABILITY',
  /** "Sponsored" labels and the disclosure explanation (no ad marketplace). */
  sponsoredDisclosures: 'EHUB_SPONSORED_DISCLOSURES',
  /** Community-approved showcases and consented following. */
  growShowcases: 'EHUB_GROW_SHOWCASES',
  /** Retention expiry fields on newly written eHub records, and the seller data export. */
  retention: 'EHUB_RETENTION',
} as const;

export type EHubFeatureName = keyof typeof EHUB_FEATURE_FLAGS;
export type EHubFeatureState = Record<EHubFeatureName, boolean>;

type Environment = { [name: string]: string | undefined };

/** Reads one flag from the server environment; anything except exactly 'enabled' is off. */
export function isEHubFeatureEnabled(name: EHubFeatureName, environment: Environment = process.env): boolean {
  return environment[EHUB_FEATURE_FLAGS[name]] === 'enabled';
}

export function readEHubFeatureState(environment: Environment = process.env): EHubFeatureState {
  return Object.fromEntries(
    (Object.keys(EHUB_FEATURE_FLAGS) as EHubFeatureName[]).map((name) => [name, isEHubFeatureEnabled(name, environment)]),
  ) as EHubFeatureState;
}

/** The state an older server (without /api/ehub/features) implies: everything off. */
export const EHUB_FEATURES_OFF: EHubFeatureState = readEHubFeatureState({});
