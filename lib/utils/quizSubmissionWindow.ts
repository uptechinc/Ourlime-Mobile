export type QuizSubmissionWindow = { opensAt: number | null; closesAt: number | null };

export function readQuizSubmissionWindow(raw: unknown): QuizSubmissionWindow | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const { opensAt, closesAt } = raw as Record<string, unknown>;
  const instant = (value: unknown): value is number | null => value === null
    || (typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 253402300799999);
  if (!instant(opensAt) || !instant(closesAt) || (opensAt !== null && closesAt !== null && opensAt >= closesAt)) return undefined;
  return { opensAt, closesAt };
}

/** The opening instant is included and the closing instant is excluded. */
export function quizSubmissionStatus(window: QuizSubmissionWindow | undefined, now: number): 'upcoming' | 'open' | 'closed' {
  if (window?.opensAt != null && now < window.opensAt) return 'upcoming';
  if (window?.closesAt != null && now >= window.closesAt) return 'closed';
  return 'open';
}

export function quizSubmissionMessage(window: QuizSubmissionWindow | undefined, now: number): string | undefined {
  if (!window) return undefined;
  const format = (value: number) => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  switch (quizSubmissionStatus(window, now)) {
    case 'upcoming': return window.opensAt !== null ? `Submissions open ${format(window.opensAt)}.` : undefined;
    case 'closed': return window.closesAt !== null ? `Submissions closed ${format(window.closesAt)}.` : undefined;
    default: return window.closesAt !== null ? `Submissions close ${format(window.closesAt)}.` : undefined;
  }
}
