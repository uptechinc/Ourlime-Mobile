// The course owner's editor (manageLearning editor_course / editor_save_lesson / editor_save_module), as the website's
// lib/eLearning/courseEditor.ts reads it.

export type EditorQuestion = {
  id: string;
  title: string;
  /** 'mcq' or 'true_false'. */
  type: string;
  options: string[];
  points: number;
  correctIndex: number | null;
  explanation: string;
};

export type EditorLesson = {
  id: string;
  moduleId: string;
  title: string;
  description: string;
  /** text, video, quiz, assignment, pdf, document… Only text bodies and quizzes are edited here. */
  type: string;
  order: number;
  /** Lesson text as HTML. */
  content: string;
  duration: number;
  questions: EditorQuestion[];
  /** Learners have answered this quiz: only its wording can change here. */
  answered: boolean;
  /** The saved record's updatedAt (ms); a save based on an older revision is refused. */
  revision: number;
};

export type EditorModule = {
  id: string;
  title: string;
  description: string;
  order: number;
  revision: number;
  lessons: EditorLesson[];
};

export type EditorCourse = {
  course: { id: string; title: string; status: string; version: number | null };
  modules: EditorModule[];
  truncated: boolean;
};

export type EditorLessonSave = {
  title: string;
  description: string;
  content?: string;
  questions?: EditorQuestion[];
};
