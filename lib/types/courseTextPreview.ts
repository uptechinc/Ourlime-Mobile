export type CourseTextPreviewState = { selected: boolean; revision: number };

export type CourseTextPreviewInput = {
  action: 'set_lesson_preview';
  courseId: string;
  lessonId: string;
  selected: boolean;
  expectedRevision: number;
};

/** Whether the catalog can share this written lesson without releasing a course file. */
export function canOfferCourseTextPreview(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false;
  const lesson = raw as Record<string, unknown>;
  return lesson.type === 'text' && lesson.isPublished !== false
    && typeof lesson.content === 'string' && Boolean(lesson.content.trim()) && !/^https?:\/\//i.test(lesson.content.trim())
    && !lesson.file && !lesson.attachedFile && !lesson.contentUrl && !lesson.contentPath
    && (!Array.isArray(lesson.attachments) || lesson.attachments.length === 0);
}
