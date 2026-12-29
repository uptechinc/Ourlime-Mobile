import { getInfoAsync } from 'expo-file-system/legacy';

/** Same cap as the `chats/` and `voiceNotes/` Storage rules (25 MB). */
export const MAX_CHAT_FILE_BYTES = 25 * 1024 * 1024;
/** Videos are trimmed to fit under this, leaving room for container overhead. */
export const CHAT_VIDEO_TARGET_BYTES = 24 * 1024 * 1024;
export const CHAT_IMAGE_MAX_DIMENSION = 1600;
export const MAX_VOICE_NOTE_SECONDS = 5 * 60;
export const MIN_VOICE_NOTE_SECONDS = 1;

export type ChatAttachmentKind = 'image' | 'video' | 'document';

export type ChatAttachmentCheck =
  | { ok: true; mimeType: string; sizeBytes: number }
  | { ok: false; reason: 'type' | 'size' | 'unreadable'; message: string; sizeBytes: number };

const EXTENSION_MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', bmp: 'image/bmp',
  mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm', '3gp': 'video/3gpp', mkv: 'video/x-matroska',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac',
  pdf: 'application/pdf',
  txt: 'text/plain', csv: 'text/csv', md: 'text/markdown', html: 'text/plain', htm: 'text/plain', xml: 'text/plain', svg: 'text/plain', json: 'text/plain', log: 'text/plain',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  zip: 'application/zip',
};

// Storage rule: image/* video/* audio/* application/pdf text/* .doc .docx
const ALLOWED_MIME = /^(image\/.+|video\/.+|audio\/.+|application\/pdf|text\/.+|application\/(msword|zip|vnd\.ms-excel|vnd\.ms-powerpoint|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet|presentationml\.presentation)))$/i;

export const ALLOWED_FILES_LABEL = 'photos, videos, audio, PDF, Word, Excel, PowerPoint, zip, CSV and text files';

export function formatMegabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// The Storage rule accepts only these text types; any other text (HTML, XML, SVG markup...) is sent as plain text, so
// a file served from Storage can never render as a page.
const STORED_TEXT_MIME = /^text\/(plain|csv|markdown)(;.*)?$/;
const AS_PLAIN_TEXT_MIME = ['application/json', 'application/javascript', 'application/xml', 'application/xhtml+xml', 'image/svg+xml'];
// The other names browsers and phones give a zip file; the Storage rule knows one.
const ZIP_MIME = ['application/x-zip-compressed', 'application/x-zip', 'multipart/x-zip'];
const OFFICE_ZIP_EXTENSIONS = ['docx', 'xlsx', 'pptx'];

/** A computer with Excel calls a .csv file "Excel", and some phones call an Office file "zip": the name decides those. */
function correctPickedType(picked: string, extension: string): string {
  if (picked === 'application/vnd.ms-excel' && extension === 'csv') return 'text/csv';
  if (picked !== 'application/zip' && !ZIP_MIME.includes(picked)) return picked;
  return OFFICE_ZIP_EXTENSIONS.includes(extension) ? EXTENSION_MIME[extension] : 'application/zip';
}

/** Office and zip files are saved to the device when opened, never shown as a page. Undefined for what a browser can show. */
export function chatContentDisposition(mimeType: string, fileName: string): string | undefined {
  if (!mimeType.startsWith('application/') || mimeType === 'application/pdf') return undefined;
  const name = encodeURIComponent(fileName.replace(/[\uD800-\uDFFF]/g, '_')).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename*=UTF-8''${name}`;
}

/** The MIME type the upload will use: picker type when useful, otherwise from the extension. */
export function resolveChatMimeType(fileName: string, pickerMimeType?: string | null, kind?: ChatAttachmentKind): string {
  const picked = (pickerMimeType || '').toLowerCase();
  const extension = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() ?? '' : '';
  if (picked && picked !== 'application/octet-stream' && picked.includes('/')) {
    // JSON/JS files are previewed as text; HTML, XML and SVG are stored as plain text (see STORED_TEXT_MIME).
    if (AS_PLAIN_TEXT_MIME.includes(picked)) return 'text/plain';
    if (picked.startsWith('text/') && !STORED_TEXT_MIME.test(picked)) return 'text/plain';
    return correctPickedType(picked, extension);
  }
  return EXTENSION_MIME[extension] ?? (kind === 'image' ? 'image/jpeg' : kind === 'video' ? 'video/mp4' : 'application/octet-stream');
}

export async function readFileSize(uri: string, reportedSize?: number | null): Promise<number> {
  if (typeof reportedSize === 'number' && reportedSize > 0) return reportedSize;
  try {
    const info = await getInfoAsync(uri);
    return info.exists && typeof info.size === 'number' ? info.size : 0;
  } catch (error: unknown) {
    console.warn('[ChatAttachmentPolicy.readFileSize] Error:', error instanceof Error ? error.message : String(error));
    return 0;
  }
}

/** Checks a picked file against the Storage rule before uploading (type + 25 MB). */
export function checkChatAttachment(fileName: string, mimeType: string, sizeBytes: number): ChatAttachmentCheck {
  if (!ALLOWED_MIME.test(mimeType)) {
    return { ok: false, reason: 'type', sizeBytes, message: `"${fileName}" can't be sent. You can send ${ALLOWED_FILES_LABEL}.` };
  }
  if (sizeBytes > MAX_CHAT_FILE_BYTES) {
    return { ok: false, reason: 'size', sizeBytes, message: `"${fileName}" is ${formatMegabytes(sizeBytes)}. Files must be 25 MB or smaller.` };
  }
  return { ok: true, mimeType, sizeBytes };
}

/** Longest clip (seconds) that should fit under the chat limit at this video's bitrate. */
export function maxVideoSecondsForLimit(durationSeconds: number, sizeBytes: number): number {
  if (durationSeconds <= 0 || sizeBytes <= 0) return 30;
  return Math.max(1, Math.floor((durationSeconds * CHAT_VIDEO_TARGET_BYTES) / sizeBytes));
}
