import type { RosterLearner } from '@/lib/types/course';

/**
 * Learners blocked from offline licences in one course (Round 3, flag mediaLicences), the same contract as the website:
 * the server lists them for the course owner or an administrator only (media_licence_blocks) with a display-safe name,
 * when, and which role blocked. Pure, so the decoding and choices are tested without the app.
 */
export type LicenceBlockRole = 'instructor' | 'admin';
export type LicenceBlock = {
  userId: string;
  displayName: string;
  blockedAt: string | null;
  blockedByRole: LicenceBlockRole;
  /** Licences the block revoked; null for blocks made before this was counted. */
  licencesRevoked: number | null;
};
export type LicenceBlockPage = { blocks: LicenceBlock[]; nextCursor: string | null };

/** The server's page size cap for one listing call. */
export const LICENCE_BLOCKS_PAGE_SIZE = 100;

type Source = { [key: string]: unknown };
const record = (value: unknown): Source => (value && typeof value === 'object' && !Array.isArray(value) ? value as Source : {});
const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** The listing response; entries without a learner id are dropped, unknown roles read as an administrator. */
export function decodeLicenceBlockPage(value: unknown): LicenceBlockPage {
  const source = record(value);
  const blocks = (Array.isArray(source.blocks) ? source.blocks : []).flatMap((entry): LicenceBlock[] => {
    const block = record(entry);
    const userId = text(block.userId);
    if (!userId) return [];
    const count = block.licencesRevoked;
    return [{
      userId, displayName: text(block.displayName) || 'Learner', blockedAt: text(block.blockedAt) || null,
      blockedByRole: block.blockedByRole === 'instructor' ? 'instructor' : 'admin',
      licencesRevoked: typeof count === 'number' && Number.isInteger(count) && count >= 0 ? count : null,
    }];
  });
  return { blocks, nextCursor: text(source.nextCursor) || null };
}

/** Roster learners who are not blocked yet, by name: the choices for "Block a learner". */
export function blockableLearners(roster: RosterLearner[], blocks: LicenceBlock[]): RosterLearner[] {
  const blocked = new Set(blocks.map((block) => block.userId));
  return roster.filter((learner) => learner.userId && !blocked.has(learner.userId))
    .sort((left, right) => left.displayName.localeCompare(right.displayName));
}

/** Appends a further page, keeping each learner once. */
export function mergeBlockPages(current: LicenceBlock[], next: LicenceBlock[]): LicenceBlock[] {
  const seen = new Set(current.map((block) => block.userId));
  return [...current, ...next.filter((block) => !seen.has(block.userId))];
}

/** "Blocked by the instructor on 28 Nov 2026 · 1 licence revoked". */
export function blockDetail(block: LicenceBlock, formatDate: (iso: string) => string): string {
  const who = block.blockedByRole === 'instructor' ? 'the instructor' : 'an administrator';
  const when = block.blockedAt ? ` on ${formatDate(block.blockedAt)}` : '';
  const count = block.licencesRevoked === null ? '' : ` · ${block.licencesRevoked} ${block.licencesRevoked === 1 ? 'licence' : 'licences'} revoked`;
  return `Blocked by ${who}${when}${count}`;
}
