import { getDownloadURL, ref } from 'firebase/storage';
import { storage } from '@/lib/firebaseConfig';
import type { CourseDraftContent, CourseDraftFile, CourseDraftLesson } from '@/lib/types/courseDraft';
import type { CourseLibraryFile } from '@/lib/types/instructor';

export type CourseEditorLesson = {
  key: string;
  title: string;
  kind: 'text' | 'video' | 'document';
  content: string;
  transcript: string;
  duration: string;
  fileId: string | null;
  sourceType?: CourseDraftLesson['type'];
  description?: string;
  isRequired?: boolean;
  isPreview?: boolean;
  /** Timed release (ISO 8601), or null/missing when the lesson opens with its module. */
  availableFrom?: string | null;
};
export type CourseEditorModule = { key: string; title: string; description: string; availableFrom?: string | null; lessons: CourseEditorLesson[] };

export function buildCourseDraft(course: CourseDraftContent['course'], modules: CourseEditorModule[], files: CourseLibraryFile[], thumbnail: CourseDraftFile | null): CourseDraftContent {
  const readyFiles = files.flatMap((file): CourseDraftFile[] => file.status === 'ready' && file.path
    ? [{ id: file.id, path: file.path, name: file.name, type: file.kind, size: file.size }] : []);
  const ids = new Set(readyFiles.map((file) => file.id));
  return {
    course,
    modules: modules.map((module) => ({
      // Release times are always sent (null when cleared) so the server can tell a cleared time from an older app build.
      id: module.key, title: module.title, description: module.description, availableFrom: module.availableFrom ?? null,
      lessons: module.lessons.map((lesson) => ({
        id: lesson.key, title: lesson.title, description: lesson.description ?? '', type: lesson.sourceType ?? (lesson.kind === 'video' ? 'video' : 'text'),
        duration: Math.max(0, Math.floor(Number(lesson.duration) || 0)), isRequired: lesson.isRequired ?? true,
        ...(lesson.isPreview && lesson.kind === 'text' && (!lesson.sourceType || lesson.sourceType === 'text') && !lesson.fileId ? { isPreview: true } : {}),
        content: lesson.content, transcript: lesson.transcript, attachedFile: lesson.fileId && ids.has(lesson.fileId) ? lesson.fileId : null,
        availableFrom: lesson.availableFrom ?? null,
      })),
    })),
    files: readyFiles, thumbnail,
  };
}

export function restoreCourseModules(draft: CourseDraftContent): CourseEditorModule[] {
  return draft.modules.map((module) => ({
    key: module.id, title: module.title, description: module.description, availableFrom: module.availableFrom ?? null,
    lessons: module.lessons.map((lesson) => ({
      key: lesson.id, title: lesson.title, description: lesson.description, sourceType: lesson.type, isRequired: lesson.isRequired, isPreview: lesson.isPreview,
      kind: lesson.type === 'video' ? 'video' : lesson.attachedFile || lesson.type === 'resource' ? 'document' : 'text',
      content: lesson.content, transcript: lesson.transcript, duration: lesson.duration ? String(lesson.duration) : '', fileId: lesson.attachedFile,
      availableFrom: lesson.availableFrom ?? null,
    })),
  }));
}

export function restoreCourseFiles(draft: CourseDraftContent): CourseLibraryFile[] {
  return draft.files.map(({ type, ...file }) => ({ ...file, kind: type, status: 'ready' }));
}

export function getDraftFileUrl(path: string): Promise<string> {
  return getDownloadURL(ref(storage, path));
}
