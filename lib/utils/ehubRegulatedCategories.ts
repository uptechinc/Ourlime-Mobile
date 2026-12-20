// Copied from the website (shared/ehubRegulatedCategories.ts); keep the two in step.
/**
 * Regulated E-Hub categories (E-Hub spec §6): a listing whose category falls in one of these groups needs staff
 * approval before it becomes public. This is the one list for the website, the app's server
 * (functions/src/web/shared) and the app (Ourlime-Mobile/lib/utils); keep the copies in step.
 *
 * A category matches a group when one of its words is one of the group's terms ("Prescription Glasses" matches
 * medicines). Matching is on whole words, case and punctuation ignored, so a broad word errs on the side of review.
 */
export const EHUB_REGULATED_CATEGORY_GROUPS = [
  { key: 'medicines', label: 'Medicines and pharmacy', terms: ['medicine', 'medicines', 'medication', 'medications', 'pharmacy', 'pharmaceutical', 'pharmaceuticals', 'prescription', 'drug', 'drugs'] },
  { key: 'health', label: 'Health products and advice', terms: ['health', 'medical', 'supplement', 'supplements', 'vitamin', 'vitamins', 'therapy', 'clinic', 'nursing'] },
  { key: 'blades', label: 'Knives and blades', terms: ['knife', 'knives', 'blade', 'blades', 'machete', 'machetes'] },
  { key: 'financial-legal', label: 'Financial and legal services', terms: ['financial', 'finance', 'loan', 'loans', 'lending', 'insurance', 'investment', 'investments', 'crypto', 'cryptocurrency', 'legal', 'lawyer', 'lawyers', 'attorney', 'attorneys'] },
  { key: 'transport', label: 'Transport', terms: ['transport', 'transportation', 'taxi', 'taxis', 'rideshare', 'chauffeur', 'haulage', 'courier', 'couriers'] },
  { key: 'food', label: 'Food', terms: ['food', 'foods', 'meal', 'meals', 'catering', 'bakery', 'baked', 'groceries', 'grocery', 'snacks', 'beverages'] },
] as const;

/**
 * Directive OL-ENG-01 POL-04: categories that may not be listed at launch at all (not even after staff review):
 * alcohol, tobacco/vaping/cannabis, firearms and weapons, gambling, adult services, and childcare. A save in one of
 * these is refused on the server. Matching is on whole words, as for the regulated groups.
 */
export const EHUB_PROHIBITED_CATEGORY_GROUPS = [
  { key: 'alcohol', label: 'Alcohol', terms: ['alcohol', 'alcoholic', 'liquor', 'liquors', 'wine', 'wines', 'beer', 'beers', 'spirits', 'rum', 'whisky', 'whiskey', 'vodka', 'gin', 'brewery', 'distillery'] },
  { key: 'tobacco-vaping', label: 'Tobacco, vaping and cannabis', terms: ['tobacco', 'cigarette', 'cigarettes', 'cigar', 'cigars', 'vape', 'vapes', 'vaping', 'ecigarette', 'shisha', 'hookah', 'cannabis', 'marijuana', 'cbd', 'thc', 'hemp'] },
  { key: 'weapons', label: 'Firearms and weapons', terms: ['weapon', 'weapons', 'firearm', 'firearms', 'rifle', 'rifles', 'pistol', 'pistols', 'ammunition', 'ammo', 'taser', 'tasers', 'explosive', 'explosives'] },
  { key: 'gambling', label: 'Gambling', terms: ['gambling', 'casino', 'casinos', 'betting', 'bets', 'sportsbook', 'lottery', 'lotto', 'poker'] },
  { key: 'adult', label: 'Adult services', terms: ['escort', 'escorts', 'erotic', 'porn', 'pornography', 'xxx', 'stripper', 'strippers'] },
  { key: 'childcare', label: 'Childcare', terms: ['childcare', 'babysitting', 'babysitter', 'nanny', 'nannies', 'daycare', 'creche'] },
] as const;

export type EHubProhibitedCategoryKey = (typeof EHUB_PROHIBITED_CATEGORY_GROUPS)[number]['key'];
export type EHubProhibitedCategory = { key: EHubProhibitedCategoryKey; label: string };

export type EHubRegulatedCategoryKey = (typeof EHUB_REGULATED_CATEGORY_GROUPS)[number]['key'];
export type EHubRegulatedCategory = { key: EHubRegulatedCategoryKey; label: string };

/** The words of a category name, lower case, without punctuation. */
function categoryWords(category: string): string[] {
  return category.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
}

/** The regulated group a category belongs to, or null when anyone may publish in it straight away. */
export function findEHubRegulatedCategory(category: unknown): EHubRegulatedCategory | null {
  if (typeof category !== 'string' || !category.trim()) return null;
  const words = new Set(categoryWords(category));
  const group = EHUB_REGULATED_CATEGORY_GROUPS.find((candidate) => candidate.terms.some((term) => words.has(term)));
  return group ? { key: group.key, label: group.label } : null;
}

/** The prohibited group a category belongs to, or null. Only categories are matched: titles give too many false hits. */
export function findEHubProhibitedCategory(...texts: unknown[]): EHubProhibitedCategory | null {
  const words = new Set(texts.flatMap((text) => (typeof text === 'string' ? categoryWords(text) : [])));
  if (!words.size) return null;
  const group = EHUB_PROHIBITED_CATEGORY_GROUPS.find((candidate) => candidate.terms.some((term) => words.has(term)));
  return group ? { key: group.key, label: group.label } : null;
}

/** The message shown when a save is refused for a prohibited category. */
export function prohibitedCategoryMessage(category: EHubProhibitedCategory): string {
  return `${category.label} cannot be listed on Ourlime. Choose a different category, or contact support if this is a mistake.`;
}

export function isEHubRegulatedCategory(category: unknown): boolean {
  return findEHubRegulatedCategory(category) !== null;
}

export type EHubListingReviewStatus = 'pending' | 'approved' | 'rejected';

/** What a product save does to its listing review. */
export type EHubListingReviewDecision = {
  /** The publication state to store: a regulated listing waiting for staff is stored hidden. */
  publicationState: 'published' | 'hidden';
  /** keep: leave the review fields as they are. pending: (re)submit for review. clear: remove them. */
  review: 'keep' | 'pending' | 'clear';
  regulated: EHubRegulatedCategory | null;
};

/**
 * Decides how a product save interacts with the regulated-category gate.
 * - Not regulated: saved as asked; any old review is cleared.
 * - Regulated and approved for this same group: saved as asked.
 * - Regulated, asked to publish, not approved for this group: stored hidden and sent to the review queue.
 * - Regulated, asked to hide: a pending request is withdrawn; a rejection stays so the seller still sees the reason.
 */
export function decideEHubListingReview(input: {
  category: string;
  requestedState: 'published' | 'hidden';
  existingStatus?: unknown;
  existingCategoryKey?: unknown;
}): EHubListingReviewDecision {
  const regulated = findEHubRegulatedCategory(input.category);
  if (!regulated) return { publicationState: input.requestedState, review: 'clear', regulated };
  if (input.existingStatus === 'approved' && input.existingCategoryKey === regulated.key) return { publicationState: input.requestedState, review: 'keep', regulated };
  if (input.requestedState === 'published') return { publicationState: 'hidden', review: 'pending', regulated };
  return { publicationState: 'hidden', review: input.existingStatus === 'pending' ? 'clear' : 'keep', regulated };
}
