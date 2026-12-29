import type { GroupMessage } from '../types/groupChat';

export type MemberChange = { id: string; text: string; at: number; kind: 'in' | 'out' };

/** Lines that use the same words about something else: the photo, an admin role, the whole group and its Community, or earlier messages shown to somebody. */
const NOT_ABOUT_PEOPLE = / removed the photo$| removed .+ as an admin$| (added|removed|moved|took) (this|the) group\b| changed the name to "| showed .+ from before they joined$/;

/** Who came in or went out, as a grey line of the chat says it, or null for any other line. */
export function memberChangeOf(line: Pick<GroupMessage, 'id' | 'type' | 'message' | 'timestamp'>): MemberChange | null {
  const text = line.message;
  if (line.type !== 'system' || NOT_ABOUT_PEOPLE.test(text)) return null;
  const change = { id: line.id, text, at: line.timestamp };
  if (/ (joined|created this group)$| added ./.test(text)) return { ...change, kind: 'in' };
  return / left$| removed ./.test(text) ? { ...change, kind: 'out' } : null;
}

/** One read of a chat's grey lines, newest first. A null cursor means there are no older ones. */
export type SystemLinePage<TCursor> = { lines: Pick<GroupMessage, 'id' | 'type' | 'message' | 'timestamp'>[]; cursor: TCursor | null };
export type MemberChangePage<TCursor> = { changes: MemberChange[]; cursor: TCursor | null };

/** Enough changes to fill the screen, and the most reads for them when other grey lines are in between. */
const CHANGES_PER_LOAD = 20;
const READS_PER_LOAD = 5;

/** The next member changes, newest first, from where the last ones stopped (null: from the newest). */
export async function loadMemberChanges<TCursor>(readLines: (cursor: TCursor | null) => Promise<SystemLinePage<TCursor>>, from: TCursor | null): Promise<MemberChangePage<TCursor>> {
  const changes: MemberChange[] = [];
  let cursor = from;
  for (let read = 0; read < READS_PER_LOAD; read += 1) {
    const page = await readLines(cursor);
    changes.push(...page.lines.map(memberChangeOf).filter((change): change is MemberChange => change !== null));
    cursor = page.cursor;
    if (cursor === null || changes.length >= CHANGES_PER_LOAD) break;
  }
  return { changes, cursor };
}
