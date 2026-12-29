import { expect, mock, test } from 'bun:test';

mock.module('expo-file-system/legacy', () => ({ getInfoAsync: async () => ({ exists: false }) }));
const { chatContentDisposition, checkChatAttachment, MAX_CHAT_FILE_BYTES, resolveChatMimeType } = await import('./ChatAttachmentPolicy.ts');

const OFFICE = 'application/vnd.openxmlformats-officedocument';

test('Excel, PowerPoint, zip, CSV and audio files can be sent', () => {
  const expected = {
    'a.xls': 'application/vnd.ms-excel', 'a.xlsx': `${OFFICE}.spreadsheetml.sheet`, 'a.ppt': 'application/vnd.ms-powerpoint', 'a.pptx': `${OFFICE}.presentationml.presentation`,
    'a.zip': 'application/zip', 'a.csv': 'text/csv', 'a.mp3': 'audio/mpeg', 'a.m4a': 'audio/mp4', 'a.wav': 'audio/wav', 'a.ogg': 'audio/ogg',
  };
  for (const [name, mimeType] of Object.entries(expected)) {
    expect(resolveChatMimeType(name)).toBe(mimeType);
    expect(checkChatAttachment(name, mimeType, 1000)).toEqual({ ok: true, mimeType, sizeBytes: 1000 });
  }
});

test('other names for the same file become the one the Storage rule knows', () => {
  expect(resolveChatMimeType('a.csv', 'application/vnd.ms-excel')).toBe('text/csv');
  expect(resolveChatMimeType('a.zip', 'application/x-zip-compressed')).toBe('application/zip');
  expect(resolveChatMimeType('a.xlsx', 'application/zip')).toBe(`${OFFICE}.spreadsheetml.sheet`);
});

test('what a browser would run as a page is stored as plain text', () => {
  for (const type of ['text/html', 'image/svg+xml', 'application/xhtml+xml', 'text/xml', 'application/javascript']) expect(resolveChatMimeType('page.zip', type)).toBe('text/plain');
  for (const name of ['page.html', 'logo.svg', 'data.xml']) expect(resolveChatMimeType(name)).toBe('text/plain');
});

test('programs, macro files and files over 25 MB are refused', () => {
  expect(checkChatAttachment('setup.exe', resolveChatMimeType('setup.exe'), 10).reason).toBe('type');
  expect(checkChatAttachment('book.xlsm', 'application/vnd.ms-excel.sheet.macroenabled.12', 10).reason).toBe('type');
  expect(checkChatAttachment('big.zip', 'application/zip', MAX_CHAT_FILE_BYTES + 1).reason).toBe('size');
});

test('Office and zip files download under their own name', () => {
  expect(chatContentDisposition('application/zip', "Ann's plan.zip")).toBe("attachment; filename*=UTF-8''Ann%27s%20plan.zip");
  expect(chatContentDisposition('application/pdf', 'a.pdf')).toBe(undefined);
  expect(chatContentDisposition('image/png', 'a.png')).toBe(undefined);
});
