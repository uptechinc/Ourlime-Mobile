const DAY_MS = 24 * 60 * 60 * 1000;
const TRINIDAD_OFFSET_MS = 4 * 60 * 60 * 1000;
const ADVANCE_BOOKING_DAYS = 90;

export function getEHubAppointmentDateRange(now = Date.now()): { min: string; max: string } {
  const today = now - TRINIDAD_OFFSET_MS;
  return {
    min: new Date(today).toISOString().slice(0, 10),
    max: new Date(today + ADVANCE_BOOKING_DAYS * DAY_MS).toISOString().slice(0, 10),
  };
}

export const EHUB_ADVERTISED_START_TIMES = Array.from({ length: 48 }, (_, slot) =>
  `${String(Math.floor(slot / 2)).padStart(2, '0')}:${slot % 2 === 0 ? '00' : '30'}`);

export function readEHubAdvertisedStartSlot(time: string): number | null {
  const slot = EHUB_ADVERTISED_START_TIMES.indexOf(time);
  return slot < 0 ? null : slot;
}

export function readEHubAppointmentDate(value: string, now = Date.now()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return null;
  const { min, max } = getEHubAppointmentDateRange(now);
  return value >= min && value <= max ? value : null;
}
