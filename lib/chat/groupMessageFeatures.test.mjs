import { describe, expect, test } from 'bun:test';
import { buildCalendarFile, calendarFileName } from './calendarFile';
import { activePins, eventText, formatEventTime, joinsAlbum, mentionsPerson, peopleByResponse, pollOptionProblem, siblingGroups, textToCopy } from './groupMessageFeatures';

const START = new Date(2026, 0, 3, 14, 0).getTime();
const HOUR = 3_600_000;
const event = (changes = {}) => ({ title: 'Picnic', description: '', place: '', startsAt: START, responses: {}, isCancelled: false, ...changes });
const photo = (id, changes = {}) => ({ id, type: 'text', senderId: 'ann', message: '', albumId: 'a1', attachment: { fileType: 'image/jpeg' }, timestamp: START, ...changes });

describe('group message features', () => {
  test('a pin whose time is over is gone; one without a time stays', () => {
    expect(activePins({ pinnedMessageIds: ['a', 'b', 'c'], pinnedUntil: { a: 10, b: 30 } }, 20)).toEqual(['b', 'c']);
  });

  test('a poll option must be new, and there is an end to them', () => {
    const poll = { options: [{ text: 'Pizza' }] };
    expect(pollOptionProblem(poll, ' ')).toBe('Write the option first.');
    expect(pollOptionProblem(poll, ' PIZZA')).toBe('This option is already there.');
    expect(pollOptionProblem(poll, 'Soup')).toBe('');
    expect(pollOptionProblem({ options: Array.from({ length: 50 }, (_, index) => ({ text: `${index}` })) }, 'Soup')).toContain('A poll can have');
  });

  test('event times, answers and the text old apps show', () => {
    expect(formatEventTime(event({ endsAt: START + 2 * HOUR }), START)).toBe('Sat 3 Jan, 2:00 PM to 4:00 PM');
    expect(formatEventTime(event(), new Date(2025, 1, 1).getTime())).toBe('Sat 3 Jan 2026, 2:00 PM');
    expect(eventText(event())).toMatch(/^Event: Picnic, Sat 3 Jan( 2026)?, 2:00 PM$/);
    expect(peopleByResponse(event({ responses: { ann: 'going', ben: 'no', cat: 'going' } }))).toEqual({ going: ['ann', 'cat'], maybe: [], no: ['ben'] });
  });

  test('photos of one album stand together, never with a failed, deleted or replying one', () => {
    expect(joinsAlbum(photo('1'), photo('2'))).toBe(true);
    expect(joinsAlbum(photo('1'), photo('2', { albumId: 'a2' }))).toBe(false);
    expect(joinsAlbum(photo('1'), photo('2', { senderId: 'ben' }))).toBe(false);
    expect(joinsAlbum(photo('1'), photo('2', { localState: 'failed' }))).toBe(false);
    expect(joinsAlbum(photo('1'), photo('2', { isDeletedForEveryone: true }))).toBe(false);
  });

  test('mentions of me, by name or everyone, but not my own', () => {
    expect(mentionsPerson(photo('1', { mentions: ['me'] }), 'me')).toBe(true);
    expect(mentionsPerson(photo('1', { mentionsAll: true }), 'me')).toBe(true);
    expect(mentionsPerson(photo('1', { mentionsAll: true, senderId: 'me' }), 'me')).toBe(false);
  });

  test('one message copies as its text, several with who and when', () => {
    const one = photo('1', { message: 'Hi', senderName: 'Ann' });
    expect(textToCopy([one], () => 'Photo')).toBe('Hi');
    expect(textToCopy([one, photo('2', { senderName: 'Ben' })], () => 'Photo')).toBe('[3 Jan 2026, 2:00 PM] Ann: Hi\n[3 Jan 2026, 2:00 PM] Ben: Photo');
  });

  test('a group on its own has no groups beside it', () => {
    const rows = [{ chatId: 'g', communityId: 'c1', kind: 'group', lastActivityAt: 9 }, { chatId: 'n', communityId: 'c1', kind: 'announcements', lastActivityAt: 1 }, { chatId: 'x', communityId: '', kind: 'group', lastActivityAt: 1 }];
    expect(siblingGroups(rows, 'c1').map((row) => row.chatId)).toEqual(['n', 'g']);
    expect(siblingGroups(rows, '')).toEqual([]);
  });

  test('the calendar file escapes text, folds long lines and ends an event without an end', () => {
    const file = buildCalendarFile('m1', event({ title: 'Eat, drink; rest', place: 'Park\nGate 2', description: 'é'.repeat(80), startsAt: Date.UTC(2026, 0, 3, 14) }), 0);
    expect(file).toContain('SUMMARY:Eat\\, drink\\; rest\r\n');
    expect(file).toContain('LOCATION:Park\\nGate 2\r\n');
    expect(file).toContain('DTSTART:20260103T140000Z\r\nDTEND:20260103T160000Z');
    expect(file.split('\r\n').every((line) => new TextEncoder().encode(line).length <= 75)).toBe(true);
    expect(file.replace(/\r\n /g, '')).toContain(`DESCRIPTION:${'é'.repeat(80)}`);
    expect(calendarFileName('Tea / cake?')).toBe('Tea  cake.ics');
    expect(calendarFileName('???')).toBe('event.ics');
  });
});
