import { useRef, useState } from 'react';
import { lessonStudyClient } from '@/lib/services/LessonStudyClientService';
import type { LessonStudyItem, LessonStudyPage } from '@/lib/types/lessonStudy';

function getMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function useLessonStudy(courseId: string, lessonId: string) {
  const [item, setItem] = useState<LessonStudyItem | null>(null);
  const [note, setNote] = useState('');
  const [bookmarked, setBookmarked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [working, setWorking] = useState(false);
  const operation = useRef(false);
  const dirty = item !== null && (item.note !== note.trim() || item.bookmarked !== bookmarked);

  function apply(result: LessonStudyItem): void {
    setItem(result);
    setNote(result.note);
    setBookmarked(result.bookmarked);
  }

  async function load(): Promise<void> {
    if (operation.current) return;
    operation.current = true;
    setWorking(true);
    setSaved(false);
    setError(null);
    try {
      apply(await lessonStudyClient.getItem(courseId, lessonId));
    } catch (failure: unknown) {
      setError(getMessage(failure, 'Unable to load your private study item.'));
    } finally {
      operation.current = false;
      setWorking(false);
    }
  }

  async function save(): Promise<void> {
    if (!item || !dirty || operation.current) return;
    operation.current = true;
    setWorking(true);
    setSaved(false);
    setError(null);
    try {
      apply(await lessonStudyClient.saveItem(item, note, bookmarked));
      setSaved(true);
    } catch (failure: unknown) {
      setError(getMessage(failure, 'Unable to save your private study item.'));
    } finally {
      operation.current = false;
      setWorking(false);
    }
  }

  return { item, note, bookmarked, setNote, setBookmarked, error, saved: saved && !dirty, working, dirty, load, save };
}

export function useLessonStudyLibrary() {
  const [page, setPage] = useState<LessonStudyPage | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const operation = useRef(false);

  async function load(cursor?: string): Promise<void> {
    if (operation.current) return;
    operation.current = true;
    setWorking(true);
    setError(null);
    try {
      const result = await lessonStudyClient.getLibrary(cursor);
      setPage((previous) => {
        if (!cursor || !previous) return result;
        const known = new Set(previous.items.map((item) => item.lessonId));
        return { ...result, items: [...previous.items, ...result.items.filter((item) => !known.has(item.lessonId))] };
      });
    } catch (failure: unknown) {
      setError(getMessage(failure, 'Unable to load your study library.'));
    } finally {
      operation.current = false;
      setWorking(false);
    }
  }

  async function remove(item: LessonStudyItem): Promise<void> {
    if (operation.current) return;
    operation.current = true;
    setWorking(true);
    setError(null);
    try {
      await lessonStudyClient.removeItem(item);
      setPage((previous) => previous ? { ...previous, items: previous.items.filter((entry) => entry.lessonId !== item.lessonId) } : previous);
    } catch (failure: unknown) {
      setError(getMessage(failure, 'Unable to remove this study item.'));
    } finally {
      operation.current = false;
      setWorking(false);
    }
  }

  return { page, working, error, load, remove };
}
