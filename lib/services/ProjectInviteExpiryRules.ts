/**
 * Expired project invitations, by the same rule as `projectInviteExpired` in firestore.rules (decision D3). Pure, with
 * no imports: lib/projects/ProjectInviteExpiryRules.ts and Ourlime-Mobile/lib/services/ProjectInviteExpiryRules.ts are
 * byte-identical copies.
 *
 * A teamMembers entry is expired when it is `pending` and its `inviteExpiresAt` is at or before now, where the rules
 * accept exactly three shapes:
 * - UTC ISO text `YYYY-MM-DDTHH:MM:SS[.fraction]Z` (what the server writes), read to the whole second, as the rules do
 *   (text of that shape that is not a calendar date makes the rule fail, which refuses the read: it counts as expired);
 * - a Firestore Timestamp;
 * - integer epoch milliseconds.
 * Accepted members, entries without an expiry and expiries in any other shape never expire (the rules let them open
 * the project). Directory list queries cannot be filtered by the rules per entry, so clients hide these projects.
 */
const ISO_INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?Z$/;

type MemberEntry = { membershipStatus?: unknown; inviteExpiresAt?: unknown };

/** The longest delay setTimeout honours (2^31 - 1 ms, about 24.8 days). */
export const MAX_TIMER_DELAY_MS = 2_147_483_647;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

export class ProjectInviteExpiryRules {
  /** Epoch milliseconds at which a stored `inviteExpiresAt` takes effect, or null when the rules ignore the value. */
  public expiresAtMs(value: unknown): number | null {
    if (typeof value === 'number') return Number.isSafeInteger(value) ? value : null;
    if (typeof value === 'string') {
      const parts = ISO_INSTANT.exec(value);
      if (!parts) return null;
      const [year, month, day, hours, minutes, seconds] = parts.slice(1, 7).map(Number);
      // The rules build the day with timestamp.date(year, month, day) and add the time of day as seconds.
      // setUTCFullYear, unlike Date.UTC, keeps years 0-99 as written.
      const date = new Date(0);
      date.setUTCFullYear(year, month - 1, day);
      // Not a calendar date (month 13, 30 February, year 0): timestamp.date() fails, and a failed rule refuses the read,
      // so the entry counts as expired already.
      if (year < 1 || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return Number.NEGATIVE_INFINITY;
      return date.getTime() + (hours * 3600 + minutes * 60 + seconds) * 1000;
    }
    if (isRecord(value) && typeof value.toMillis === 'function') {
      const millis: unknown = value.toMillis();
      return typeof millis === 'number' && Number.isFinite(millis) ? millis : null;
    }
    return null;
  }

  /** True when the entry is a pending invitation whose expiry has passed. */
  public expired(member: MemberEntry | null | undefined, nowMs: number = Date.now()): boolean {
    if (!isRecord(member) || member.membershipStatus !== 'pending') return false;
    const expiresAt = this.expiresAtMs(member.inviteExpiresAt);
    return expiresAt !== null && expiresAt <= nowMs;
  }

  /** True when `viewerId`'s own entry in a raw project document is an expired invitation (owners never are). */
  public expiredForViewer(project: unknown, viewerId: string, nowMs: number = Date.now()): boolean {
    if (!isRecord(project) || !viewerId || project.ownerId === viewerId || !isRecord(project.teamMembers)) return false;
    const entry = project.teamMembers[viewerId];
    return isRecord(entry) && this.expired(entry, nowMs);
  }

  /**
   * When a pending entry's expiry takes effect, as finite epoch milliseconds, so a list can hide it at that moment without
   * a refetch; null for accepted members, entries that never expire and text that is not a calendar date.
   */
  public pendingExpiryMs(member: MemberEntry | null | undefined): number | null {
    if (!isRecord(member) || member.membershipStatus !== 'pending') return null;
    const expiresAt = this.expiresAtMs(member.inviteExpiresAt);
    return expiresAt !== null && Number.isFinite(expiresAt) ? expiresAt : null;
  }

  /**
   * How long to wait before re-filtering a list at the earliest of these expiries (epoch milliseconds; null and undefined
   * are skipped): 0 when one has already passed, at most MAX_TIMER_DELAY_MS (setTimeout fires at once for longer delays,
   * so a later expiry is waited for in steps), and null when nothing in the list will expire.
   */
  public timerDelayMs(expiries: Iterable<number | null | undefined>, nowMs: number = Date.now()): number | null {
    let earliest: number | null = null;
    for (const expiry of expiries) {
      if (typeof expiry === 'number' && Number.isFinite(expiry) && (earliest === null || expiry < earliest)) earliest = expiry;
    }
    return earliest === null ? null : Math.min(Math.max(earliest - nowMs, 0), MAX_TIMER_DELAY_MS);
  }

  /** The entries whose expiry (from `expiryOf`) has not passed at `nowMs`; the same array when none has. */
  public visible<T>(entries: T[], expiryOf: (entry: T) => number | null | undefined, nowMs: number = Date.now()): T[] {
    const kept = entries.filter((entry) => {
      const expiry = expiryOf(entry);
      return typeof expiry !== 'number' || expiry > nowMs;
    });
    return kept.length === entries.length ? entries : kept;
  }

  /** A stored expiry as text for display records: text unchanged, a Timestamp or epoch milliseconds as ISO, else ''. */
  public text(value: unknown): string {
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || isRecord(value)) {
      const millis = this.expiresAtMs(value);
      return millis === null ? '' : new Date(millis).toISOString();
    }
    return '';
  }
}

export const projectInviteExpiryRules = new ProjectInviteExpiryRules();
