import { eventEnd } from './groupMessageFeatures';
import type { GroupEvent } from '../types/groupChat';

const LINE_BYTES = 73;

/** iCalendar text: backslash, comma, semicolon and new lines are written with a backslash. */
const escapeText = (text: string): string => text.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
const utcStamp = (timestamp: number): string => new Date(timestamp).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Lines longer than 75 bytes go on in the next line after a space. A letter or emoji is never cut in two. */
function foldLine(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let part = '';
  let size = 0;
  for (const letter of line) {
    const bytes = encoder.encode(letter).length;
    if (size + bytes > LINE_BYTES) {
        parts.push(part);
        part = '';
        size = 0;
    }
    part += letter;
    size += bytes;
  }
  return [...parts, part].join('\r\n ');
}

/** The event as an .ics file, which every calendar opens. The same message always has the same id, so adding it again updates it. */
export function buildCalendarFile(messageId: string, event: GroupEvent, now = Date.now()): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Ourlime//Group events//EN',
    'CALSCALE:GREGORIAN',
    'BEGIN:VEVENT',
    `UID:${messageId}@ourlime`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART:${utcStamp(event.startsAt)}`,
    `DTEND:${utcStamp(eventEnd(event))}`,
    `SUMMARY:${escapeText(event.title)}`,
    ...(event.description ? [`DESCRIPTION:${escapeText(event.description)}`] : []),
    ...(event.place ? [`LOCATION:${escapeText(event.place)}`] : []),
    ...(event.isCancelled ? ['STATUS:CANCELLED'] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

export const calendarFileName = (title: string): string => `${title.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60) || 'event'}.ics`;
