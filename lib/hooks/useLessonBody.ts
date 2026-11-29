import { useCallback, useEffect, useState } from 'react';
import { courseService } from '@/lib/services/CourseService';
import type { CourseLesson } from '@/lib/types/course';
import type { LessonBodyAction } from '@/lib/services/LessonStaffViewRules';

export type LessonBodyState = {
  /** The lesson with its body once loaded (the input lesson while loading, on error, or when nothing is held back). */
  lesson: CourseLesson | null;
  status: 'ready' | 'loading' | 'error';
  error: string;
  retry: () => void;
};

const errorMessage = (error: unknown): string => {
  const message = error instanceof Error && error.message ? error.message : '';
  return message.replace(/^(functions\/)?[a-z-]+:\s*/i, '') || 'This lesson could not load. Check your connection and try again.';
};

/**
 * Loads a timed lesson's held-back body (lesson.bodyGated) when `enabled`: the lesson has opened, or the reader is the
 * course's instructor. A lesson without the marker is returned as it is. `action` is lesson_body, or the read-only
 * lesson_body_preview for course staff in a staff preview session (LessonStaffViewRules heldBodyAction).
 */
export function useLessonBody(lesson: CourseLesson | null, enabled: boolean, action: LessonBodyAction = 'lesson_body'): LessonBodyState {
  const [loaded, setLoaded] = useState<{ key: string; lesson: CourseLesson } | null>(null);
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const needed = Boolean(lesson?.bodyGated && enabled);
  const key = lesson ? JSON.stringify([lesson.courseId, lesson.id, action, attempt]) : '';

  useEffect(() => {
    if (!needed || !lesson) return;
    let cancelled = false;
    courseService.getLessonBody(lesson, action)
      .then((next) => { if (!cancelled) setLoaded({ key, lesson: next }); })
      .catch((error: unknown) => {
        console.error('[useLessonBody] Error:', error instanceof Error ? error.message : 'Unknown error');
        if (!cancelled) setFailed({ key, message: errorMessage(error) });
      });
    return () => { cancelled = true; };
    // `lesson` changes identity when the curriculum reloads; the key names what is loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needed, key]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  if (!needed) return { lesson, status: 'ready', error: '', retry };
  if (loaded?.key === key) return { lesson: loaded.lesson, status: 'ready', error: '', retry };
  if (failed?.key === key) return { lesson, status: 'error', error: failed.message, retry };
  return { lesson, status: 'loading', error: '', retry };
}
