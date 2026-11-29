import { useEffect, useMemo, useRef, useState } from 'react';
import { app } from '@/lib/firebaseConfig';
import {
  COURSE_ATTACHMENT_TEXT_BATCH,
  COURSE_ATTACHMENT_TEXT_MAX_INDEX,
  courseAttachmentTextFormat,
  courseAttachmentTextKey,
  type CourseAttachmentTextFormat,
  type CourseAttachmentTextTarget,
} from '@/lib/types/courseAttachmentTextSearch';
import { readStorageObject } from '@/lib/services/StorageObjectUrl';
import { courseMediaLinkService } from '@/lib/services/CourseMediaLinkService';

type SearchResource = { id: string; title: string; format?: string; url: string };
type SearchLesson = {
  id: string;
  title: string;
  isPublished?: boolean;
  attachments?: readonly { name: string; url: string; sourceIndex?: number }[];
};
type SearchModule = {
  title: string;
  isPublished?: boolean;
  resources?: readonly SearchResource[];
  lessons?: readonly SearchLesson[];
};

type SearchRow = {
  key: string;
  target: CourseAttachmentTextTarget;
  title: string;
  location: string;
  url: string;
  format: CourseAttachmentTextFormat;
};

type SearchAttempt = { url: string; matched: boolean };

/**
 * The managed course files a learner can search: plain text, plus PDF and Word files when `includeDocuments` (the
 * server's documentAttachmentSearch flag) is on. Published modules and lessons only, links into this course's own
 * folder in the app bucket, and each attachment under the index it has in the stored lesson record.
 */
export function listManagedTextAttachments(
  courseId: string,
  modules: readonly SearchModule[],
  bucket = app.options.storageBucket,
  includeDocuments = false,
): SearchRow[] {
  if (!bucket) return [];
  const rows = new Map<string, SearchRow>();
  const add = (target: CourseAttachmentTextTarget, title: string, url: string, location: string, format: CourseAttachmentTextFormat) => {
    const object = readStorageObject(url, bucket);
    if (!object?.path.startsWith('courseFiles/' + courseId + '/') || object.versioned) return;
    const key = courseAttachmentTextKey(target);
    rows.set(key, { key, target, title, location, url, format });
  };
  for (const courseModule of modules) {
    if (courseModule.isPublished === false) continue;
    for (const resource of courseModule.resources ?? []) {
      const format = courseAttachmentTextFormat(resource.title, resource.format, includeDocuments);
      if (format) add({ kind: 'resource', resourceId: resource.id }, resource.title, resource.url, courseModule.title, format);
    }
    for (const lesson of courseModule.lessons ?? []) {
      if (lesson.isPublished === false) continue;
      lesson.attachments?.forEach((attachment, position) => {
        const index = attachment.sourceIndex ?? position;
        const format = courseAttachmentTextFormat(attachment.name, undefined, includeDocuments);
        if (index <= COURSE_ATTACHMENT_TEXT_MAX_INDEX && format) {
          add({ kind: 'lesson_attachment', lessonId: lesson.id, index }, attachment.name, attachment.url, lesson.title, format);
        }
      });
    }
  }
  return [...rows.values()];
}

/** The results component mounts anew when the signed-in user, course or query changes. */
export function useCourseAttachmentTextSearch(courseId: string, query: string, modules: readonly SearchModule[], includeDocuments = false) {
  const candidates = useMemo(
    () => listManagedTextAttachments(courseId, modules, app.options.storageBucket, includeDocuments),
    [courseId, modules, includeDocuments],
  );
  const [attempts, setAttempts] = useState<ReadonlyMap<string, SearchAttempt>>(new Map());
  const [skipped, setSkipped] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const active = useRef(false);
  const inFlight = useRef(false);

  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const pending = candidates.filter((row) => attempts.get(row.key)?.url !== row.url);
  const matches = candidates.filter((row) => {
    const attempt = attempts.get(row.key);
    return attempt?.url === row.url && attempt.matched;
  });

  const handleSearch = async () => {
    if (inFlight.current || pending.length === 0) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    const batch = pending.slice(0, COURSE_ATTACHMENT_TEXT_BATCH);
    try {
      const page = await courseMediaLinkService.searchAttachmentText({ courseId, query, targets: batch.map(({ target }) => target) });
      if (!active.current) return;
      const matchedKeys = new Set(page.matchedKeys);
      setAttempts((previous) => {
        const next = new Map(previous);
        for (const { key, url } of batch) next.set(key, { url, matched: matchedKeys.has(key) });
        return next;
      });
      setSkipped((previous) => previous + page.skipped);
    } catch (error: unknown) {
      if (!active.current) return;
      if (error && typeof error === 'object' && 'code' in error && error.code === 'functions/permission-denied') {
        setAttempts(new Map());
        setSkipped(0);
        setError('You no longer have access to search these attachments.');
      } else {
        setError('Attachment search failed. Please try again.');
      }
    } finally {
      inFlight.current = false;
      if (active.current) setBusy(false);
    }
  };
  return { total: candidates.length, pending: pending.length, matches, skipped, busy, error, handleSearch };
}
