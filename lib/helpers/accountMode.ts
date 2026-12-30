/**
 * Student and Regular: the two modes of one account (users/{uid}.accountType), as on the website
 * (Ourlime-Web shared/accountMode.ts; keep the two in step). Only the server changes it after registration.
 */
export type AccountMode = 'student' | 'regular';

export const REGULAR_MINIMUM_AGE = 16;

export const ACCOUNT_MODE_LABELS: Record<AccountMode, string> = { student: 'Student', regular: 'Regular' };

/** The website's student levels, stored as users/{uid}.studentLevel. */
export const STUDENT_LEVELS: readonly string[] = [
  'Primary School',
  'Secondary School Form 1',
  'Secondary School Form 2',
  'Secondary School Form 3',
  'Secondary School Form 4',
  'Secondary School Form 5',
  'Other Student',
];

/** An account without a type is Regular. Any other value holds staff rights on older accounts, so it has no mode. */
export function readAccountMode(value: unknown): AccountMode | null {
  if (value === undefined || value === null || value === '') return 'regular';
  return value === 'student' || value === 'regular' ? value : null;
}

/** Whether a saved birth date (YYYY-MM-DD) is too recent for Regular. False when there is none: the server then asks for it. */
export function isTooYoungForRegular(birthDate: string, today: Date = new Date()): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate.trim());
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const hadBirthday = today.getUTCMonth() + 1 > month || (today.getUTCMonth() + 1 === month && today.getUTCDate() >= day);
  return today.getUTCFullYear() - year - (hadBirthday ? 0 : 1) < REGULAR_MINIMUM_AGE;
}
