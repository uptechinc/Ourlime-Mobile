import { useEffect, useState } from 'react';
import { auth } from '@/lib/firebaseConfig';
import { courseService } from '@/lib/services/CourseService';
import { LEARNER_VIEW, type LessonStaffView } from '@/lib/services/LessonStaffViewRules';

/**
 * The reader's staff view of one course (instructor, administrator, assistant of any class, or learner; staff preview);
 * `loading` until it is known. `instructorId` is undefined while the course is loading.
 */
export function useLessonStaffView(userId: string | null | undefined, courseId: string, instructorId: string | undefined): { view: LessonStaffView; loading: boolean } {
  const key = JSON.stringify([userId ?? '', courseId, instructorId ?? '']);
  const [loaded, setLoaded] = useState<{ key: string; view: LessonStaffView } | null>(null);

  useEffect(() => {
    if (!userId || !courseId || instructorId === undefined) return;
    let cancelled = false;
    courseService.getLessonStaffView(courseId, instructorId)
      .then((view) => { if (!cancelled && auth.currentUser?.uid === userId) setLoaded({ key, view }); })
      .catch(() => { if (!cancelled) setLoaded({ key, view: LEARNER_VIEW }); });
    return () => { cancelled = true; };
  }, [courseId, instructorId, key, userId]);

  if (!userId) return { view: LEARNER_VIEW, loading: false };
  if (loaded?.key === key) return { view: loaded.view, loading: false };
  return { view: LEARNER_VIEW, loading: true };
}
