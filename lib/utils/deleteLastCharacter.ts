// Code points that attach to the character before them: variation selectors, the keycap mark, skin tones, tag letters.
const ATTACHED_MARK = /^[\u{FE0E}\u{FE0F}\u{20E3}\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}]$/u;
const ZERO_WIDTH_JOINER = '\u200D';
const REGIONAL_INDICATOR = /^[\u{1F1E6}-\u{1F1FF}]$/u;

/** Removes the last whole character (code point plus the marks attached to it) from `points`. */
function popCharacter(points: string[]): string | undefined {
    while (points.length > 0 && ATTACHED_MARK.test(points[points.length - 1])) points.pop();
    return points.pop();
}

/**
 * The text without its last character as a person sees it, for a backspace key. Removing one UTF-16 unit cut emoji
 * in half and left a broken "?" that could be sent; this removes a whole emoji, including skin tones (👍🏽),
 * joined emoji (👨‍👩‍👧) and flags (🇹🇹).
 */
export function deleteLastCharacter(text: string): string {
    if (!text) return text;
    const points = Array.from(text);
    const removed = popCharacter(points);
    // Joined emoji: keep removing while the character before is joined on.
    while (points.length > 0 && points[points.length - 1] === ZERO_WIDTH_JOINER) {
        points.pop();
        popCharacter(points);
    }
    // A flag is two regional indicators; remove its first half too when the one removed closed a pair.
    if (removed && REGIONAL_INDICATOR.test(removed)) {
        let before = 0;
        while (before < points.length && REGIONAL_INDICATOR.test(points[points.length - 1 - before])) before += 1;
        if (before % 2 === 1) points.pop();
    }
    return points.join('');
}
