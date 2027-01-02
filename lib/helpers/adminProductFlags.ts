/**
 * Words that may mean a listing is not allowed on the marketplace. Copied from the website
 * (lib/helpers/adminProducts.ts, detectProhibitedKeywords); keep the two lists in step.
 */
const PROHIBITED_KEYWORDS: readonly string[] = ['gun', 'firearm', 'weapon', 'ammo', 'counterfeit', 'replica', 'fake', 'tobacco', 'vape', 'nicotine', 'drug', 'prescription', 'pill', 'explosive', 'stolen', 'hack', 'crack'];

/** The flagged words in a listing's text. A word counts when it starts with one of them ("guns", "fakes"). */
export function detectProhibitedKeywords(text: string): string[] {
	return PROHIBITED_KEYWORDS.filter((keyword) => new RegExp(`\\b${keyword}`, 'i').test(text));
}
