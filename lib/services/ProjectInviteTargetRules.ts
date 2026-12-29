import type { InviteOutcome } from '@/lib/types/projectWork';

/** Someone picked for an invitation. `target` is what the server gets: a user ID, an @username or an email address. */
export type InviteTarget = { target: string; name: string; userId: string; avatar: string };
export type InviteTone = 'success' | 'neutral' | 'danger';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME = /^@[^\s@,;]{1,50}$/;
const typed = (value: string): InviteTarget => ({ target: value, name: value, userId: '', avatar: '' });

/** Reads typed or pasted people out of the invite box. Pure. */
export class ProjectInviteTargetRules {
  /**
   * Every finished email address and @username in the text, and what is left to keep typing. A word is finished when a
   * space, comma, semicolon or new line follows it, or when `isSubmitted`: then a single plain word is a username too.
   */
  public read(text: string, isSubmitted = false): { targets: InviteTarget[]; rest: string } {
    const isLastFinished = isSubmitted || /[\s,;]$/.test(text);
    // "Ana <ana@example.com>" is how mail apps copy an address.
    const words = text.replace(/[<>"]/g, ' ').split(/[\s,;]+/).filter(Boolean);
    const targets: InviteTarget[] = [];
    const rest = words.filter((word, index) => {
      const isFinished = index < words.length - 1 || isLastFinished;
      const value = this.targetOf(word, isSubmitted && words.length === 1);
      if (!isFinished || !value) return true;
      if (!targets.some((entry) => this.key(entry.target) === this.key(value))) targets.push(typed(value));
      return false;
    });
    if (targets.length === 0) return { targets, rest: isSubmitted ? text.trim() : text };
    // Names around pasted addresses are not a search.
    const hasPastedNames = targets.some((entry) => EMAIL.test(entry.target)) && /[<,;\n]/.test(text);
    return { targets, rest: hasPastedNames ? '' : rest.join(' ') };
  }

  public add(current: readonly InviteTarget[], added: readonly InviteTarget[]): InviteTarget[] {
    const keys = new Set(current.map((entry) => this.key(entry.target)));
    return [...current, ...added.filter((entry) => { const key = this.key(entry.target); return !keys.has(key) && Boolean(keys.add(key)); })];
  }

  /** What happened to one person, in words. */
  public outcomeText(outcome: InviteOutcome): { label: string; tone: InviteTone } {
    if (outcome.status === 'invited') return { label: 'Invited', tone: 'success' };
    if (outcome.status === 'emailed') return { label: 'Email sent', tone: 'success' };
    if (outcome.status === 'already_member') return { label: 'Already here', tone: 'neutral' };
    if (outcome.status === 'already_invited') return { label: 'Already invited', tone: 'neutral' };
    return { label: 'Not invited', tone: 'danger' };
  }

  public sameTarget(first: string, second: string): boolean { return this.key(first) === this.key(second); }

  private targetOf(word: string, isAlone: boolean): string {
    if (EMAIL.test(word)) return word.toLowerCase();
    if (USERNAME.test(word)) return word;
    return isAlone && USERNAME.test(`@${word}`) ? `@${word}` : '';
  }

  private key(target: string): string { return target.trim().toLowerCase(); }
}

export const projectInviteTargetRules = new ProjectInviteTargetRules();
