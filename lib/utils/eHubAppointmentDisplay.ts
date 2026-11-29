import { EHUB_WEEKDAYS, type EHubAppointmentSlot, type EHubAvailableDay, type EHubDateHours } from '@/lib/types/ehubQuotes';

export const EHUB_APPOINTMENT_TIMES = Array.from({ length: 48 }, (_, index) => `${String(Math.floor(index / 2)).padStart(2, '0')}:${index % 2 === 0 ? '00' : '30'}`);

export function formatEHubHour(tick: number): string {
  return EHUB_APPOINTMENT_TIMES[tick] ?? '24:00';
}

export function formatProviderHours(hours: readonly EHubAvailableDay[]): string[] {
  return hours.map(({ weekday, start, end }) => `${EHUB_WEEKDAYS[weekday]} · ${formatEHubHour(start)}–${formatEHubHour(end)}`);
}

export function fitsProviderAvailability(
  day: string, time: string, duration: number, hours?: readonly EHubAvailableDay[], closedDates?: readonly string[], dateHours?: readonly EHubDateHours[],
): boolean {
  if (!hours && !closedDates?.length && !dateHours?.length) return true;
  const epoch = Date.parse(`${day}T00:00:00Z`);
  const tick = EHUB_APPOINTMENT_TIMES.indexOf(time);
  if (!Number.isFinite(epoch) || tick < 0) return false;
  return Array.from({ length: duration / 30 }, (_, offset) => tick + offset).every((interval) => {
    const date = new Date(epoch + Math.floor(interval / 48) * 86_400_000);
    const dateKey = date.toISOString().slice(0, 10);
    if (closedDates?.includes(dateKey)) return false;
    const timeOfDay = interval % 48;
    const custom = dateHours?.find((entry) => entry.date === dateKey);
    const window = custom ?? hours?.find((entry) => entry.weekday === date.getUTCDay());
    return custom || hours ? Boolean(window && window.start <= timeOfDay && timeOfDay < window.end) : true;
  });
}

export function localCalendarDay(date: Date): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

export function proposedTimeFits(slot: EHubAppointmentSlot, hours?: readonly EHubAvailableDay[], closedDates?: readonly string[], dateHours?: readonly EHubDateHours[]): boolean {
  if (!hours && !closedDates?.length && !dateHours?.length) return true;
  const clock = new Date(slot.startsAt - 4 * 60 * 60_000).toISOString();
  return fitsProviderAvailability(clock.slice(0, 10), clock.slice(11, 16), slot.duration, hours, closedDates, dateHours);
}

const appointmentDate = new Intl.DateTimeFormat('en-TT', {
  timeZone: 'America/Port_of_Spain', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
});

export function formatEHubAppointment(startsAt: number, duration: number): string {
  return `${appointmentDate.format(startsAt)} · ${duration} min · Trinidad and Tobago time`;
}

/** Plain labels for an administrator's missed-appointment decision, from a participant's point of view. */
export const EHUB_RESOLUTION_OUTCOME_LABELS = {
  completed: 'The appointment took place',
  missed_by_buyer: 'Missed by the customer',
  missed_by_provider: 'Missed by the provider',
  no_fault: 'Missed, with no one at fault',
} as const;

/** Labels and screen-reader descriptions for the coarse availability summary. */
export const EHUB_COARSE_STATUS_LABELS = {
  open: { label: 'Open', description: 'Many advertised times are free' },
  limited: { label: 'Limited', description: 'Few advertised times are free' },
  full: { label: 'Full', description: 'No advertised times are free' },
  closed: { label: 'Closed', description: 'No advertised hours' },
} as const;

const coarseDay = new Intl.DateTimeFormat('en-TT', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' });

/** "Mon 30 Nov" for a YYYY-MM-DD date (already a Trinidad and Tobago calendar date). */
export function formatCoarseDay(date: string): string {
  return coarseDay.format(Date.parse(`${date}T12:00:00Z`));
}
