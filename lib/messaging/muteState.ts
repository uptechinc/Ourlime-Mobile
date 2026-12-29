/** "Always" is stored as Number.MAX_SAFE_INTEGER; 0 or null means not muted. */
export const MUTED_ALWAYS = Number.MAX_SAFE_INTEGER;

/** A timed mute counts only until its time passes. */
export function isMuteActive(mutedUntil: number | null | undefined, now = Date.now()): boolean {
  return typeof mutedUntil === 'number' && mutedUntil > now;
}

/** When the first of these mutes ends, or null when none has an end. */
export function nextMuteEnd(mutes: readonly (number | null | undefined)[], now = Date.now()): number | null {
  const ends = mutes.filter((mutedUntil): mutedUntil is number => isMuteActive(mutedUntil, now) && mutedUntil !== MUTED_ALWAYS);
  return ends.length > 0 ? Math.min(...ends) : null;
}
