// Copied from the website (shared/ehubTimeZone.ts); keep the two in step.
/**
 * Provider time zones and booking buffers for E-Hub appointments. One copy for the website, the app's server
 * (functions/src/web/shared) and the app (Ourlime-Mobile/lib/utils).
 *
 * A provider's weekly hours, date hours and the day and time people pick for an appointment are read in the
 * provider's time zone. Providers who never chose one use Trinidad and Tobago time (UTC-04:00, no daylight saving),
 * which is what every appointment used before time zones existed.
 */
export const EHUB_DEFAULT_TIME_ZONE = 'America/Port_of_Spain';

/** Zones offered in the availability editor; the server accepts any zone the runtime knows. */
export const EHUB_PROVIDER_TIME_ZONES = [
  { id: 'America/Port_of_Spain', label: 'Trinidad and Tobago (AST)' },
  { id: 'America/Barbados', label: 'Barbados (AST)' },
  { id: 'America/Guyana', label: 'Guyana (GYT)' },
  { id: 'America/Jamaica', label: 'Jamaica (EST)' },
  { id: 'America/Puerto_Rico', label: 'Eastern Caribbean (AST)' },
  { id: 'America/Caracas', label: 'Venezuela (VET)' },
  { id: 'America/New_York', label: 'US Eastern' },
  { id: 'America/Toronto', label: 'Canada Eastern' },
  { id: 'America/Chicago', label: 'US Central' },
  { id: 'America/Los_Angeles', label: 'US Pacific' },
  { id: 'Europe/London', label: 'United Kingdom' },
] as const;

/** Minutes a provider can keep free before or after each appointment. Bookings use half-hour steps. */
export const EHUB_APPOINTMENT_BUFFER_OPTIONS = [0, 30, 60, 90, 120] as const;
export type EHubAppointmentBufferMinutes = (typeof EHUB_APPOINTMENT_BUFFER_OPTIONS)[number];

const MINUTE_MS = 60_000;

/** The zone when the runtime knows it, otherwise null. */
export function readEHubTimeZone(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim() || value.length > 64) return null;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: value.trim() }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

export function readEHubBufferMinutes(value: unknown): EHubAppointmentBufferMinutes {
  return EHUB_APPOINTMENT_BUFFER_OPTIONS.find((option) => option === value) ?? 0;
}

export function getEHubTimeZoneLabel(timeZone: string | null | undefined): string {
  const zone = timeZone || EHUB_DEFAULT_TIME_ZONE;
  return EHUB_PROVIDER_TIME_ZONES.find((option) => option.id === zone)?.label ?? zone.replace(/_/g, ' ');
}

export type EHubZonedParts = { date: string; weekday: number; minutes: number };

/** The local calendar date (YYYY-MM-DD), weekday (0 = Sunday) and minutes after midnight of an instant in a zone. */
export function getEHubZonedParts(instant: number, timeZone: string): EHubZonedParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short',
  }).formatToParts(new Date(instant));
  const read = (type: Intl.DateTimeFormatPartTypes): string => parts.find((part) => part.type === type)?.value ?? '';
  const date = `${read('year')}-${read('month')}-${read('day')}`;
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(read('weekday'));
  return { date, weekday, minutes: (Number(read('hour')) % 24) * 60 + Number(read('minute')) };
}

/** Minutes the zone is ahead of UTC at an instant (Trinidad and Tobago: -240). */
function offsetMinutes(instant: number, timeZone: string): number {
  const local = getEHubZonedParts(instant, timeZone);
  const asUtc = Date.parse(`${local.date}T00:00:00Z`) + local.minutes * MINUTE_MS;
  return Math.round((asUtc - Math.floor(instant / MINUTE_MS) * MINUTE_MS) / MINUTE_MS);
}

/**
 * The instant a local day (YYYY-MM-DD) and time (HH:MM) in a zone names, or null when it does not exist there (a
 * daylight-saving gap) or is malformed. A time repeated when clocks go back reads as its first occurrence.
 */
export function getEHubZonedInstant(day: string, time: string, timeZone: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const naive = Date.parse(`${day}T${time}:00Z`);
  if (!Number.isFinite(naive)) return null;
  const candidates = [...new Set([offsetMinutes(naive - 14 * 60 * MINUTE_MS, timeZone), offsetMinutes(naive + 14 * 60 * MINUTE_MS, timeZone)])]
    .map((offset) => naive - offset * MINUTE_MS)
    .filter((instant) => {
      const parts = getEHubZonedParts(instant, timeZone);
      return parts.date === day && parts.minutes === Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
    })
    .sort((left, right) => left - right);
  return candidates[0] ?? null;
}
