import { describe, expect, test } from 'bun:test';

const { readActionTaken, readAuditLog, readEmailLog, readModerationHistory, readNotificationsSent, readReportConversation } = await import('./reportHistory.ts');
const at = (seconds) => ({ seconds });

describe('reportHistory', () => {
  test('the end of an action comes from its time and duration', () => {
    expect(readActionTaken({ action: 'posting_disabled', reason: 'spam', duration: 5000, timestamp: at(10) }).expiresAtMs).toBe(15000);
    expect(readActionTaken({ action: 'account_perma_banned', duration: -1, timestamp: at(10) }).expiresAtMs).toBe(0);
    expect(readActionTaken(null)).toBeNull();
  });
  test('history is newest first and the audit log oldest first', () => {
    const documents = [{ id: 'a', data: { action: 'one', createdAt: at(1), timestamp: at(1) } }, { id: 'b', data: { action: 'two_x', details: 'why', createdAt: at(2), timestamp: at(2) } }];
    expect(readModerationHistory(documents).map((item) => item.id)).toEqual(['b', 'a']);
    expect(readAuditLog(documents).map((item) => item.text)).toEqual(['one', 'two x: why']);
  });
  test('emails show who and the result', () => {
    expect(readEmailLog([{ id: 'a', data: { recipientRole: 'content_owner', status: 'failed', error: 'bounced', createdAt: at(1) } }])[0].text).toBe('To content owner: failed (bounced)');
  });
  test('missing notification parts read as not sent', () => {
    expect(readNotificationsSent({ inApp: { reporter: true } })).toEqual({ inApp: { reporter: true, contentOwner: false }, email: { reporter: false, contentOwner: false } });
  });
  test('conversation entries keep the attachment name and the time', () => {
    const [entry] = readReportConversation([{ id: 'm1', senderId: 'u1', message: 'hi', timestampMs: 42, attachment: { fileName: 'a.pdf' } }, 'broken']);
    expect(entry).toMatchObject({ id: 'm1', senderId: 'u1', fileName: 'a.pdf', atMs: 42 });
  });
});
