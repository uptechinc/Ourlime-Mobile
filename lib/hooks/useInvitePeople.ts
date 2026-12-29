import { useCallback, useState } from 'react';
import { projectInviteTargetRules, type InviteTarget } from '@/lib/services/ProjectInviteTargetRules';
import { projectWorkErrorMessage, projectWorkService } from '@/lib/services/ProjectWorkService';
import type { ProjectRole } from '@/lib/types/project';
import { PROJECT_WORK_LIMITS, type InviteOutcome } from '@/lib/types/projectWork';

export type InviteRole = Exclude<ProjectRole, 'owner'>;
export type InviteResult = InviteTarget & { outcome: InviteOutcome };

/** Several people, one role, one answer per person. */
export function useInvitePeople(projectId: string, onInvited?: (results: InviteResult[]) => void) {
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<InviteTarget[]>([]);
  const [role, setRole] = useState<InviteRole>('member');
  const [results, setResults] = useState<InviteResult[] | null>(null);
  const [error, setError] = useState('');
  const [isSending, setIsSending] = useState(false);

  const change = (next: string, isSubmitted = false): void => {
    const { targets, rest } = projectInviteTargetRules.read(next, isSubmitted);
    if (targets.length) setChosen((current) => projectInviteTargetRules.add(current, targets));
    setText(rest);
    setError('');
  };
  const toggle = (person: InviteTarget): void => {
    setChosen((current) => (current.some((entry) => entry.target === person.target) ? current.filter((entry) => entry.target !== person.target) : [...current, person]));
    setText('');
    setError('');
  };

  const send = useCallback(async (): Promise<void> => {
    // An address or @username still in the box counts too, so "type an email, tap Invite" works. A name is only a search.
    const people = projectInviteTargetRules.add(chosen, text.includes('@') ? projectInviteTargetRules.read(text, true).targets : []);
    if (isSending || people.length === 0) return;
    if (people.length > PROJECT_WORK_LIMITS.inviteTargets) { setError(`Invite up to ${PROJECT_WORK_LIMITS.inviteTargets} people at a time.`); return; }
    setIsSending(true);
    setError('');
    try {
      const outcomes = await projectWorkService.invite(projectId, people.map((person) => person.target), role);
      const next = people.map((person): InviteResult => ({
        ...person,
        outcome: outcomes.find((outcome) => projectInviteTargetRules.sameTarget(outcome.target, person.target)) ?? { target: person.target, status: 'failed', reason: 'No answer for this person. Try again.' },
      }));
      setResults(next);
      setText('');
      setChosen([]);
      if (next.some((entry) => entry.outcome.status === 'invited' || entry.outcome.status === 'emailed')) onInvited?.(next);
    } catch (cause: unknown) {
      setChosen(people);
      setText('');
      setError(projectWorkErrorMessage(cause, 'Nobody was invited. Try again.'));
    } finally {
      setIsSending(false);
    }
  }, [chosen, isSending, onInvited, projectId, role, text]);

  /** Back to choosing, with the people it did not work for still chosen. */
  const startAgain = (): void => {
    setChosen((results ?? []).filter((entry) => entry.outcome.status === 'failed').map(({ target, name, userId, avatar }) => ({ target, name, userId, avatar })));
    setResults(null);
  };
  return { text, change, chosen, toggle, role, setRole, results, startAgain, error, isSending, send };
}
