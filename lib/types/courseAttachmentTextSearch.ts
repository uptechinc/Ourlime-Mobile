export const COURSE_ATTACHMENT_TEXT_BATCH = 8;
export const COURSE_ATTACHMENT_TEXT_MAX_BYTES = 64 * 1024;
export const COURSE_ATTACHMENT_TEXT_MAX_INDEX = 49;

export type CourseAttachmentTextTarget =
  | { kind: 'resource'; resourceId: string }
  | { kind: 'lesson_attachment'; lessonId: string; index: number };

export type CourseAttachmentTextInput = {
  courseId: string;
  query: string;
  targets: CourseAttachmentTextTarget[];
};

export type CourseAttachmentTextPage = { matchedKeys: string[]; skipped: number };

export function courseAttachmentTextKey(target: CourseAttachmentTextTarget): string {
  return target.kind === 'resource' ? 'resource:' + target.resourceId : 'lesson:' + target.lessonId + ':' + target.index;
}

export function isCourseTextFilename(name: string, format?: string): boolean {
  return /\.txt$/i.test(name.trim()) || format?.trim().toLowerCase() === 'txt';
}

export function normalizeCourseAttachmentText(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Formats whose contents can be searched. PDF and Word only when the server's documentAttachmentSearch flag is on. */
export type CourseAttachmentTextFormat = 'txt' | 'pdf' | 'docx';

/** PDF and Word files larger than this are not searched (their extracted text is capped separately on the server). */
export const COURSE_DOCUMENT_ATTACHMENT_MAX_BYTES = 2 * 1024 * 1024;

/** The searchable format of a file from its name or stored format, or null. Documents only with `includeDocuments`. */
export function courseAttachmentTextFormat(name: string, format?: string, includeDocuments = false): CourseAttachmentTextFormat | null {
  if (isCourseTextFilename(name, format)) return 'txt';
  if (!includeDocuments) return null;
  const trimmed = name.trim();
  const stored = format?.trim().toLowerCase();
  if (/\.pdf$/i.test(trimmed) || stored === 'pdf') return 'pdf';
  if (/\.docx$/i.test(trimmed) || stored === 'docx') return 'docx';
  return null;
}
