export const TITLE_LIMIT = 200;
/** The most tasks one paste can make. */
export const PASTE_LIMIT = 50;

/** Task titles from pasted text: one per line, without list marks, numbers or tick boxes (website titlesFrom). */
export function pastedTitles(text: string): string[] {
  return text.split(/\r\n|\r|\n/)
    .map((line) => line.trim().replace(/^(?:[-*•–]|\d{1,3}[.)])\s+/, '').replace(/^\[[ xX]?\]\s*/, '').trim().slice(0, TITLE_LIMIT))
    .filter(Boolean)
    .slice(0, PASTE_LIMIT);
}
