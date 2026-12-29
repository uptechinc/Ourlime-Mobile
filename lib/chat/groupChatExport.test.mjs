import { describe, expect, test } from 'bun:test';
import { chatAsText, exportFileName } from './groupChatExport.ts';

const at = new Date(2026, 0, 3, 14, 5).getTime();
const message = (patch) => ({ id: 'a', senderId: 'ann', senderName: 'Ann Lee', senderImage: '', message: 'Hello', type: 'text', timestamp: at, ...patch });

describe('chatAsText', () => {
  test('dates, names and grey lines', () => {
    const lines = chatAsText('Tool shed', [message({ type: 'system', message: 'Ann Lee created this group' }), message({})], at).split('\r\n');
    expect(lines).toEqual(['Tool shed', 'Exported 3 Jan 2026, 2:05 PM · 2 messages', '', '[3 Jan 2026, 2:05 PM] Ann Lee created this group', '[3 Jan 2026, 2:05 PM] Ann Lee: Hello', '']);
  });
  test('files, polls, stickers, replies and deleted messages', () => {
    const text = chatAsText('A', [
      message({ message: '', attachment: { url: 'https://x/secret-token', fileName: 'plan.pdf', fileType: '', fileSize: 1 } }),
      message({ type: 'poll', message: 'Poll: Day?', poll: { question: 'Day?', options: [{ id: '1', text: 'Mon' }], allowMultiple: false, votes: { 1: ['ben'] }, closed: false } }),
      message({ type: 'sticker', message: '' }),
      message({ replyTo: { messageId: 'b', originalMessage: 'x', originalSenderId: 'ben', originalSenderName: 'Ben' } }),
      message({ isDeletedForEveryone: true, message: '' }),
      message({ type: 'event', message: 'Event: Picnic, Sat 3 Jan, 2:00 PM' }),
    ], at);
    ['Ann Lee: (file: plan.pdf)', 'Poll: Day?\n  - Mon (1 vote)', 'Ann Lee: Sticker', '(reply to Ben) Hello', 'This message was deleted', 'Event: Picnic, Sat 3 Jan, 2:00 PM'].forEach((part) => expect(text.includes(part)).toBe(true));
    // Whoever gets the file must not get the links to the files.
    expect(text.includes('secret-token')).toBe(false);
  });
  test('file name', () => {
    expect(exportFileName('A/B: "team"?')).toBe('Chat - A B team .txt'.replace(' .txt', '.txt'));
    expect(exportFileName('///')).toBe('Chat - group.txt');
  });
});
