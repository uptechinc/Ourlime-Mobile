import { useEffect, useRef, useState } from 'react';
import { instructorService } from '@/lib/services/InstructorService';
import type { CourseTextPreviewInput, CourseTextPreviewState } from '@/lib/types/courseTextPreview';

export function useCourseTextPreview(courseId: string, lessonId: string, startingPreview: CourseTextPreviewState) {
  const [preview, setPreview] = useState(startingPreview);
  const [selected, setSelected] = useState(startingPreview.selected);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const live = useRef(false);
  const running = useRef(false);

  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);

  const save = async () => {
    if (running.current || selected === preview.selected) return;
    running.current = true;
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const input: CourseTextPreviewInput = { action: 'set_lesson_preview', courseId, lessonId, selected, expectedRevision: preview.revision };
      const next = await instructorService.setTextPreview(input);
      if (!live.current) return;
      setPreview(next);
      setSelected(next.selected);
      setSaved(true);
    } catch (cause: unknown) {
      if (live.current) setError(cause instanceof Error ? cause.message : 'The preview could not be updated.');
    } finally {
      running.current = false;
      if (live.current) setBusy(false);
    }
  };

  return { preview, selected, change: (value: boolean) => { setSelected(value); setSaved(false); setError(''); }, busy, error, saved, save };
}
