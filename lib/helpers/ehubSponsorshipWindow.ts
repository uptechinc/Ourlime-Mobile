const DAY_MS = 86_400_000;
/** The server allows at most this many days, and a start at most this far ahead. */
export const EHUB_SPONSORSHIP_MAX_DAYS = 90;

const toDay = (date: Date): string => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const addDays = (day: string, days: number): string => new Date(Date.parse(`${day}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

/** The chosen days as Trinidad and Tobago days: from the start of the first to the end of the last. */
export function toSponsorshipWindow(firstDay: Date, lastDay: Date): { startsAt: string; endsAt: string } {
  return { startsAt: `${toDay(firstDay)}T00:00:00-04:00`, endsAt: `${addDays(toDay(lastDay), 1)}T00:00:00-04:00` };
}

const TRINIDAD_OFFSET_MS = 4 * 3_600_000;
/** The Trinidad and Tobago day of a moment, as a date the day fields show. */
const toDayDate = (timeMs: number): Date => {
  const day = new Date(timeMs - TRINIDAD_OFFSET_MS);
  return new Date(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate());
};

/** The first and last day of a saved window, or null when it is missing or already over. */
export function readSponsorshipDays(startsAt: string | null, endsAt: string | null, now: Date = new Date()): { firstDay: Date; lastDay: Date } | null {
  const start = Date.parse(startsAt ?? '');
  const end = Date.parse(endsAt ?? '');
  if (Number.isNaN(start) || Number.isNaN(end) || end <= now.getTime()) return null;
  return { firstDay: toDayDate(start), lastDay: toDayDate(end - 1) };
}

/** Why the chosen days cannot be used, or '' when they can. */
export function getSponsorshipWindowProblem(firstDay: Date | null, lastDay: Date | null): string {
  if (!firstDay || !lastDay) return 'Choose the first and the last day.';
  const days = (Date.parse(`${toDay(lastDay)}T12:00:00Z`) - Date.parse(`${toDay(firstDay)}T12:00:00Z`)) / DAY_MS + 1;
  if (days < 1) return 'The last day must be on or after the first day.';
  return days > EHUB_SPONSORSHIP_MAX_DAYS ? `A sponsorship can last at most ${EHUB_SPONSORSHIP_MAX_DAYS} days.` : '';
}

/** A storefront ID, or the ID at the end of a pasted storefront link. */
export function readStorefrontId(text: string): string {
  const path = text.trim().split(/[?#]/)[0].replace(/\/+$/, '');
  return path.slice(path.lastIndexOf('/') + 1);
}
