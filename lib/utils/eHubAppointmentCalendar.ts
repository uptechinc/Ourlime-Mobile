type AppointmentCalendarSlot = { startsAt: number; duration: number };

function calendarTime(epoch: number): string {
  return new Date(epoch).toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z';
}

/** Keep the calendar copy generic because it can be shared outside Ourlime. */
export function buildAppointmentCalendar({ startsAt, duration }: AppointmentCalendarSlot, uid: string, revision: number, now = Date.now()): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ourlime//Service Appointments//EN',
    'BEGIN:VEVENT',
    `UID:ehub-appointment-${uid}@ourlime.com`,
    `SEQUENCE:${revision}`,
    `DTSTAMP:${calendarTime(now)}`,
    `DTSTART:${calendarTime(startsAt)}`,
    `DTEND:${calendarTime(startsAt + duration * 60_000)}`,
    'SUMMARY:EHub service appointment',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}
