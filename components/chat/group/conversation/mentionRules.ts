import type { GroupChatMember } from '@/lib/types/groupChat';

export type PickedMention = { userId: string; name: string };
export type MentionQuery = { start: number; end: number; query: string };
export type TextPart = { text: string; isMention: boolean };

/** Where the cursor is after an edit, from the text before and after it (the input reports its cursor separately). */
export function caretAfterEdit(before: string, after: string): number {
  const longestSuffix = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < longestSuffix && before[prefix] === after[prefix]) prefix += 1;
  let suffix = 0;
  while (suffix < longestSuffix - prefix && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix += 1;
  return after.length - suffix;
}

/** The @name being typed at the cursor, or null. A name may have one space, so "@Ana Pe" still finds Ana Perez. */
export function findMentionQuery(text: string, caret: number): MentionQuery | null {
  const match = text.slice(0, caret).match(/(^|[\s(])@([\p{L}\p{N}_.'’-]*(?: [\p{L}\p{N}_.'’-]*)?)$/u);
  return match ? { start: caret - match[2].length - 1, end: caret, query: match[2] } : null;
}

/**
 * Whom this person may be offered to mention. Where the list of people is hidden, only the admins and whoever wrote
 * something in the loaded messages: the names below the message box must not give the list away.
 */
export function mentionableMembers(members: readonly GroupChatMember[], canSeeMembers: boolean, writerIds: ReadonlySet<string>): readonly GroupChatMember[] {
  return canSeeMembers ? members : members.filter((member) => member.role === 'admin' || writerIds.has(member.userId));
}

export function matchMembers(members: readonly GroupChatMember[], query: string, viewerId: string, limit = 20): GroupChatMember[] {
  const wanted = query.trim().toLocaleLowerCase();
  return members.filter((member) => {
    if (member.userId === viewerId) return false;
    const name = member.name.toLocaleLowerCase();
    return !wanted || name.startsWith(wanted) || name.split(/\s+/).some((word) => word.startsWith(wanted)) || member.userName.toLocaleLowerCase().startsWith(wanted);
  }).slice(0, limit);
}

/** A name that was just finished ("@Ann ") is not being typed any more. */
export const isMentionFinished = ({ query }: MentionQuery, names: readonly string[]): boolean => query.endsWith(' ') && names.some((name) => name.toLocaleLowerCase() === query.trim().toLocaleLowerCase());

/** The text with the @name being typed finished. */
export const insertMention = (text: string, { start, end }: MentionQuery, name: string): string => `${text.slice(0, start)}@${name} ${text.slice(end).replace(/^ /, '')}`;

const isNameEnd = (text: string, index: number): boolean => !/^[\p{L}\p{N}_]/u.test(text.slice(index, index + 2));

/** The picked people who are still named in the text; "@Ann" does not count inside "@Anna". */
export function collectMentions(text: string, picked: readonly PickedMention[]): string[] {
  const isNamed = ({ name }: PickedMention): boolean => {
    for (let from = text.indexOf(`@${name}`); from >= 0; from = text.indexOf(`@${name}`, from + 1)) {
      if (isNameEnd(text, from + name.length + 1)) return true;
    }
    return false;
  };
  return [...new Set(picked.filter(isNamed).map((mention) => mention.userId))];
}

export const mentionsEveryone = (text: string): boolean => /(^|[\s(])@all(?![\p{L}\p{N}_])/iu.test(text);

/** Splits text so the @names in it can be drawn stronger. */
export function splitMentions(text: string, names: readonly string[], includeAll: boolean): TextPart[] {
  const wanted = names.filter(Boolean).sort((left, right) => right.length - left.length).map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (includeAll) wanted.push('all');
  if (wanted.length === 0) return [{ text, isMention: false }];
  const parts: TextPart[] = [];
  let cursor = 0;
  for (const match of text.matchAll(new RegExp(`@(?:${wanted.join('|')})(?![\\p{L}\\p{N}_])`, 'giu'))) {
    const start = match.index ?? 0;
    if (start > cursor) parts.push({ text: text.slice(cursor, start), isMention: false });
    parts.push({ text: match[0], isMention: true });
    cursor = start + match[0].length;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), isMention: false });
  return parts;
}
