export const STUDY_NOTE_LIMIT = 3000;

export type LessonStudyItem = {
  lessonId: string;
  courseId: string;
  bookmarked: boolean;
  note: string;
  revision: number;
  updatedAt: number | null;
};

export type LessonStudyEntry = LessonStudyItem & {
  lesson: { title: string; courseTitle: string; kind: 'lesson' | 'quiz' | 'assignment' } | null;
};

export type LessonStudyPage = { items: LessonStudyEntry[]; cursor: string | null };
export type LessonStudyInput =
  | { action: 'study_list'; cursor?: string }
  | { action: 'study_get'; courseId: string; lessonId: string }
  | { action: 'study_save'; courseId: string; lessonId: string; expectedRevision: number; bookmarked: boolean; note: string }
  | { action: 'study_remove'; lessonId: string; expectedRevision: number };
