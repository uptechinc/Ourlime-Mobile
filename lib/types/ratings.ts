/**
 * E-Hub ratings shared by the website, the app and Cloud Functions (functions/src/RatingService.ts).
 * Copied from the website repo (shared/types/ratings.ts); keep the two in step.
 *
 * - Service ratings: serviceReviews/{providerId}_{reviewerId}, one per member per E-Hub provider (business). The
 *   provider's aggregate lives on businesses/{providerId}: rating.overall, rating.criteria, rating.recommendPercent,
 *   reviews.total, reviews.distribution.
 * - E-Hub product ratings: ehubProductReviews/{productId}_{reviewerId}, one per member per product. The aggregate
 *   lives on ehubProducts/{productId}: rating, ratingCount, ratingDistribution (exposed by the product APIs).
 * Every write goes through the callables below; clients may only read published reviews.
 */

export const SERVICE_REVIEW_CRITERIA = ['attitude', 'punctuality', 'presentation', 'quality', 'communication', 'value'] as const;
export type ServiceReviewCriterion = (typeof SERVICE_REVIEW_CRITERIA)[number];

/** Labels the website and app show for each criterion. */
export const SERVICE_REVIEW_CRITERIA_LABELS: { [key in ServiceReviewCriterion]: string } = {
  attitude: 'Attitude & courtesy',
  punctuality: 'Punctuality',
  presentation: 'Presentation & attire',
  quality: 'Quality of work',
  communication: 'Communication',
  value: 'Value for money',
};

export const RATING_LIMITS = {
  serviceComment: 1000,
  serviceUsed: 80,
  productTitle: 120,
  productComment: 2000,
  moderationReason: 500,
  ownerReply: 800,
  appealMessage: 1000,
  appealMessageMin: 10,
  listPageSize: 20,
  listPageSizeMax: 50,
} as const;

export type ReviewStatus = 'published' | 'hidden';
export type ReviewKind = 'service' | 'product';
/** A seller reply hidden by a moderator independently of the review. */
export type ReplyModerationState = 'hidden' | null;
/** Each criterion is optional: null means the reviewer did not rate it. */
export type ServiceReviewCriteriaScores = { [key in ServiceReviewCriterion]: number | null };
/** Star counts, keyed '1' to '5'. */
export type RatingDistribution = { '1': number; '2': number; '3': number; '4': number; '5': number };

/** Reason codes the eligibility callables return and the submit callables put in HttpsError details.reason. */
export type ReviewIneligibleReason =
  | 'SIGN_IN_REQUIRED'
  | 'ACCOUNT_RESTRICTED'
  | 'OWN_LISTING'
  | 'NO_INTERACTION'
  | 'CATEGORY_RESTRICTED'
  | 'NOT_FOUND';

export const REVIEW_INELIGIBLE_MESSAGES: { [key in ReviewIneligibleReason]: string } = {
  SIGN_IN_REQUIRED: 'Sign in to leave a rating.',
  ACCOUNT_RESTRICTED: 'Your account cannot leave ratings right now.',
  OWN_LISTING: 'You cannot rate your own business or products.',
  NO_INTERACTION: 'You can rate this provider after a completed appointment or an order request.',
  CATEGORY_RESTRICTED: 'Ratings are not open for this category yet.',
  NOT_FOUND: 'This provider or product is no longer available.',
};
/** CATEGORY_RESTRICTED for a member who already rated: while ratings are paused they can delete but not edit. */
export const CATEGORY_PAUSED_EDIT_MESSAGE = 'Ratings for this category are paused, so ratings cannot be changed. You can still delete yours.';
/** The product wording of NO_INTERACTION. */
export const PRODUCT_NO_INTERACTION_MESSAGE = 'Send this store an order request first, then you can rate its products.';

// ── Documents as stored in Firestore (timestamps are Firestore Timestamps) ──

export type ServiceReviewDocument<TTimestamp> = {
  providerId: string;
  providerOwnerId: string;
  reviewerId: string;
  reviewerName: string;
  reviewerAvatar: string | null;
  overall: number;
  criteria: ServiceReviewCriteriaScores;
  wouldRecommend: boolean | null;
  comment: string;
  serviceUsed: string | null;
  status: ReviewStatus;
  providerReply: null | { message: string; repliedAt: TTimestamp };
  providerReplyRevision?: number;
  /** 'hidden' while a moderator has hidden the seller's reply (providerReply is then null; the text is kept server-side). */
  providerReplyModeration?: ReplyModerationState;
  createdAt: TTimestamp;
  updatedAt: TTimestamp;
  /** Views only, while EHUB_RATING_CATEGORY_CONTROLS is on: left before its category's ratings were paused (never stored). */
  earlierRating?: boolean;
};

export type EHubProductReviewDocument<TTimestamp> = {
  productId: string;
  storeId: string;
  storeOwnerId: string;
  reviewerId: string;
  reviewerName: string;
  reviewerAvatar: string | null;
  rating: number;
  title: string;
  comment: string;
  verifiedCustomer: boolean;
  status: ReviewStatus;
  providerReply?: null | { message: string; repliedAt: TTimestamp };
  providerReplyRevision?: number;
  /** 'hidden' while a moderator has hidden the seller's reply (providerReply is then null; the text is kept server-side). */
  providerReplyModeration?: ReplyModerationState;
  createdAt: TTimestamp;
  updatedAt: TTimestamp;
  /** Views only, while EHUB_RATING_CATEGORY_CONTROLS is on: left before its category's ratings were paused (never stored). */
  earlierRating?: boolean;
};

// ── Callable payloads (timestamps are ISO strings) ──

export type ServiceReview = ServiceReviewDocument<string> & { id: string };
export type EHubProductReview = EHubProductReviewDocument<string> & { id: string };

export type EHubReviewReplyRequest = { kind: 'service' | 'product'; reviewId: string; expectedRevision: number; message: string | null };
export type EHubReviewReplyResult = { reply: { message: string; repliedAt: string } | null; revision: number };

/** submitServiceReview. providerId is the public provider id (/ehub/providers/{id}): a business id or a storefront id. */
export type SubmitServiceReviewRequest = {
  providerId: string;
  overall: number;
  criteria?: Partial<ServiceReviewCriteriaScores>;
  wouldRecommend?: boolean | null;
  comment?: string;
  serviceUsed?: string | null;
};
export type SubmitServiceReviewResponse = { review: ServiceReview; created: boolean; aggregate: ServiceRatingAggregate };

export type DeleteServiceReviewRequest = { providerId: string };
export type DeleteServiceReviewResponse = { deleted: boolean; aggregate: ServiceRatingAggregate };

export type ServiceReviewEligibilityRequest = { providerId: string };
export type ServiceReviewEligibilityResponse = {
  canReview: boolean;
  reason: ReviewIneligibleReason | null;
  message: string | null;
  /** The businesses document id the reviews and aggregate belong to (query serviceReviews by this). */
  providerId: string | null;
  /** The caller's own review (also when hidden by a moderator), to prefill an edit. */
  existingReview: ServiceReview | null;
};

export type ListServiceReviewsRequest = { providerId: string; limit?: number; cursor?: string | null };
export type ListServiceReviewsResponse = { providerId: string; reviews: ServiceReview[]; nextCursor: string | null; aggregate: ServiceRatingAggregate };

export type ModerateReviewRequest = { reviewId: string; status: ReviewStatus; reason?: string };
export type ModerateServiceReviewResponse = { review: ServiceReview; aggregate: ServiceRatingAggregate };

export type SubmitEHubProductReviewRequest = { productId: string; rating: number; title?: string; comment?: string };
export type SubmitEHubProductReviewResponse = { review: EHubProductReview; created: boolean; aggregate: EHubProductRatingAggregate };
export type DeleteEHubProductReviewRequest = { productId: string };
export type DeleteEHubProductReviewResponse = { deleted: boolean; aggregate: EHubProductRatingAggregate };
export type EHubProductReviewEligibilityRequest = { productId: string };
export type EHubProductReviewEligibilityResponse = {
  canReview: boolean;
  reason: ReviewIneligibleReason | null;
  message: string | null;
  /** Whether a new review would be marked verifiedCustomer (an order request included this product). */
  verifiedCustomer: boolean;
  existingReview: EHubProductReview | null;
};
export type ListEHubProductReviewsRequest = { productId: string; limit?: number; cursor?: string | null };
export type ListEHubProductReviewsResponse = { productId: string; reviews: EHubProductReview[]; nextCursor: string | null; aggregate: EHubProductRatingAggregate };
export type ModerateEHubProductReviewResponse = { review: EHubProductReview; aggregate: EHubProductRatingAggregate };

// ── Aggregates as returned by the callables (a projection of the stored fields) ──

export type ServiceRatingAggregate = {
  /** Average overall stars, one decimal; 0 when there are no published reviews. */
  overall: number;
  total: number;
  distribution: RatingDistribution;
  criteria: { [key in ServiceReviewCriterion]: { average: number; count: number } };
  /** Whole percent of reviewers who answered the question and would recommend; null when nobody answered. */
  recommendPercent: number | null;
  /** Only while EHUB_RATING_CATEGORY_CONTROLS is on: whether the public average is withheld (see RatingPublicDisplay). */
  display?: RatingPublicDisplay;
};

export type EHubProductRatingAggregate = {
  rating: number;
  ratingCount: number;
  ratingDistribution: RatingDistribution;
  /** Only while EHUB_RATING_CATEGORY_CONTROLS is on: whether the public average is withheld (see RatingPublicDisplay). */
  display?: RatingPublicDisplay;
};

// ── Small samples ──

/** Below this many published ratings an average is shown with a note that it is based on very few ratings. */
export const RATING_SMALL_SAMPLE_SIZE = 5;

/** The uncertainty note shown next to an average from 1 to RATING_SMALL_SAMPLE_SIZE - 1 ratings, otherwise null. */
export function ratingSampleNote(count: number, unit: 'rating' | 'review' = 'rating'): string | null {
  if (!Number.isFinite(count) || count < 1 || count >= RATING_SMALL_SAMPLE_SIZE) return null;
  return `Based on only ${count} ${count === 1 ? unit : `${unit}s`}, so this average may change as more people ${unit === 'rating' ? 'rate' : 'review'}.`;
}

// ── Rating policy: category controls and minimum-count averages (flag ratingCategoryControls, EHUB_RATING_CATEGORY_CONTROLS) ──

/** With the flag on and no stored policy, an average is public from this many published ratings. */
export const RATING_MINIMUM_PUBLIC_COUNT_DEFAULT = 3;
export const RATING_MINIMUM_PUBLIC_COUNT_MAX = 20;
export const RATING_RESTRICTED_CATEGORY_LIMIT = 50;
export const RATING_CATEGORY_KEY_MAX = 80;
/** Hints shown to administrators only. Never applied: the stored list starts empty and the owner chooses every entry. */
export const RATING_SUGGESTED_RESTRICTED_CATEGORIES = ['medicines', 'health', 'financial', 'legal', 'childcare', 'transport', 'food'] as const;

/** Why a public average is withheld: too few published ratings, or the category's ratings are paused. */
export type RatingAverageWithheld = 'below_minimum' | 'category_restricted';
/** Sent with every public aggregate while the flag is on. When withheld, the averages, distribution and recommend figure are zeroed. */
export type RatingPublicDisplay = { minimumPublicCount: number; withheld: RatingAverageWithheld | null };

/** A category key as policies store and compare it: trimmed, lower case, single spaces (taxonomy ids such as "svc.plumbing" pass unchanged). */
export function normalizeRatingCategoryKey(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ').slice(0, RATING_CATEGORY_KEY_MAX);
}

/** The policy administrators edit (ehubRatingPolicy/current). */
export type RatingPolicy = { restrictedCategories: string[]; minimumPublicCount: number; revision: number; updatedAt: string | null };
export type RatingPolicyChange = { id: string; at: string; actorId: string; reason: string | null; added: string[]; removed: string[]; minimumPublicCount: { from: number; to: number } | null };
/** getEHubRatingPolicy (administrators). enabled mirrors the server flag; with it off the policy cannot be changed and has no effect. */
export type GetRatingPolicyResponse = { enabled: boolean; policy: RatingPolicy; history: RatingPolicyChange[] };
export type UpdateRatingPolicyRequest = { expectedRevision: number; restrictedCategories: string[]; minimumPublicCount: number; reason?: string };
export type UpdateRatingPolicyResponse = { policy: RatingPolicy; change: RatingPolicyChange | null };
/** getEHubRatingDisplayPolicy (public): only what clients need to show an average; the restricted list is not exposed. */
export type RatingDisplayPolicy = { enabled: boolean; minimumPublicCount: number };
export const RATING_DISPLAY_POLICY_OFF: RatingDisplayPolicy = { enabled: false, minimumPublicCount: 1 };

export type RatingDisplayState = 'none' | 'average' | 'insufficient' | 'paused';
export type RatingDisplay = {
  state: RatingDisplayState;
  /** The average to show (one decimal), only when state is 'average'. */
  average: number | null;
  count: number;
  /** Text shown instead of the stars: "Not enough ratings yet (2)", "Ratings paused", "No ratings yet"; '' for an average. */
  label: string;
  /** The small-sample note for an average from 1 to RATING_SMALL_SAMPLE_SIZE - 1 ratings. */
  note: string | null;
  accessibilityLabel: string;
};

/**
 * How every client shows an average: rating sections, product detail, provider headers and discovery cards. `display` is
 * what the rating callables send while the flag is on; for other DTOs pass the policy (getEHubRatingDisplayPolicy, or
 * { enabled: features.ratingCategoryControls } for the default minimum). With the flag off (no display, policy off or
 * null) this is today's behaviour: an average from 1 rating, with the small-sample note.
 */
export function ratingDisplayFor(
  aggregate: { average: number | null | undefined; count: number | null | undefined; display?: RatingPublicDisplay | null },
  policy: { enabled: boolean; minimumPublicCount?: number } | null = null,
  unit: 'rating' | 'review' = 'rating',
): RatingDisplay {
  const count = typeof aggregate.count === 'number' && Number.isFinite(aggregate.count) && aggregate.count > 0 ? Math.floor(aggregate.count) : 0;
  const plural = `${unit}s`;
  const counted = (value: number): string => `${value} ${value === 1 ? unit : plural}`;
  if (aggregate.display?.withheld === 'category_restricted') {
    return {
      state: 'paused', average: null, count, label: 'Ratings paused', note: null,
      accessibilityLabel: count ? `Ratings are paused for this category. ${counted(count)} from before, not averaged.` : 'Ratings are paused for this category.',
    };
  }
  if (count === 0) return { state: 'none', average: null, count: 0, label: `No ${plural} yet`, note: null, accessibilityLabel: `No ${plural} yet` };
  const minimum = aggregate.display?.minimumPublicCount
    ?? (policy?.enabled ? Math.max(1, Math.floor(policy.minimumPublicCount ?? RATING_MINIMUM_PUBLIC_COUNT_DEFAULT)) : 1);
  const average = typeof aggregate.average === 'number' && Number.isFinite(aggregate.average) && aggregate.average > 0 ? Math.round(aggregate.average * 10) / 10 : null;
  if (aggregate.display?.withheld === 'below_minimum' || count < minimum) {
    const label = `Not enough ${plural} yet (${count})`;
    return { state: 'insufficient', average: null, count, label, note: null, accessibilityLabel: `${label}. An average is shown from ${counted(minimum)}.` };
  }
  // A count without a usable average (damaged totals) reads as no ratings rather than a zero average.
  if (average === null) return { state: 'none', average: null, count, label: `No ${plural} yet`, note: null, accessibilityLabel: `No ${plural} yet` };
  return { state: 'average', average, count, label: '', note: ratingSampleNote(count, unit), accessibilityLabel: `Rated ${average.toFixed(1)} out of 5 from ${counted(count)}` };
}

// ── Seller reply moderation (administrators; callable moderateEHubReviewReply) ──

export type ModerateReviewReplyRequest = { kind: ReviewKind; reviewId: string; action: 'hide' | 'restore'; reason?: string };
export type ModerateReviewReplyResponse = {
  kind: ReviewKind;
  reviewId: string;
  replyModeration: ReplyModerationState;
  /** The public reply after the change (null while hidden). */
  reply: { message: string; repliedAt: string } | null;
  revision: number;
};

// ── Moderation appeals (callables getEHubRatingAppealState, submitEHubRatingAppeal; administrators listEHubRatingAppeals, resolveEHubRatingAppeal) ──

/** What was hidden: the reviewer's own review, or the seller's reply to a review. */
export type RatingAppealSubject = 'review' | 'reply';
export type RatingAppealStatus = 'open' | 'upheld' | 'restored';
export type RatingAppealRefusal = 'SIGN_IN_REQUIRED' | 'ACCOUNT_RESTRICTED' | 'NOT_FOUND' | 'NOT_HIDDEN' | 'ALREADY_APPEALED' | 'RATE_LIMITED';

export const RATING_APPEAL_REFUSAL_MESSAGES: { [key in RatingAppealRefusal]: string } = {
  SIGN_IN_REQUIRED: 'Sign in to appeal.',
  ACCOUNT_RESTRICTED: 'Your account cannot send appeals right now.',
  NOT_FOUND: 'This review is unavailable.',
  NOT_HIDDEN: 'Only content a moderator hid can be appealed.',
  ALREADY_APPEALED: 'You already appealed this decision.',
  RATE_LIMITED: 'You have sent too many appeals today. Try again tomorrow.',
};

export const RATING_APPEAL_STATUS_LABELS: { [key in RatingAppealStatus]: string } = {
  open: 'Appeal sent. A moderator will review it.',
  upheld: 'Appeal reviewed. The moderator kept it hidden.',
  restored: 'Appeal accepted. It is visible again.',
};

/** Appeals one member may send in a rolling 24 hours. */
export const RATING_APPEALS_PER_DAY = 5;

/** An appeal as its author sees it. */
export type RatingAppeal = {
  id: string;
  kind: ReviewKind;
  subject: RatingAppealSubject;
  reviewId: string;
  status: RatingAppealStatus;
  message: string;
  createdAt: string;
  resolvedAt: string | null;
  resolutionNote: string | null;
};

/** An appeal as administrators see it, with the hidden content and the decision being appealed. */
export type AdminRatingAppeal = RatingAppeal & {
  appellantId: string;
  appellantName: string;
  /** The provider (business) id of a service review or the product id of a product review. */
  targetId: string;
  moderationReason: string | null;
  hiddenAt: string;
  hiddenText: string;
  resolvedBy: string | null;
};

export type RatingAppealStateRequest = { kind: ReviewKind; subject: RatingAppealSubject; reviewId: string };
export type RatingAppealStateResponse = {
  canAppeal: boolean;
  reason: RatingAppealRefusal | null;
  message: string | null;
  /** The reason the moderator gave when hiding it (shown only to its author). */
  moderationReason: string | null;
  /** The appeal against the current decision, if one was sent. */
  appeal: RatingAppeal | null;
};
export type SubmitRatingAppealRequest = RatingAppealStateRequest & { message: string };
export type SubmitRatingAppealResponse = { appeal: RatingAppeal };
export type ListRatingAppealsRequest = { status?: 'open' | 'all'; limit?: number };
export type ListRatingAppealsResponse = { appeals: AdminRatingAppeal[] };
export type ResolveRatingAppealRequest = { appealId: string; decision: 'uphold' | 'restore'; note?: string };
export type ResolveRatingAppealResponse = { appeal: AdminRatingAppeal };
