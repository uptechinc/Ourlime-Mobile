import { withCleanup } from '@/lib/utils/withCleanup';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import { projectTaskThreadService } from '@/lib/services/ProjectTaskThreadService';
import type { Comment, TaskAuditLogEntry } from '@/lib/types/project';

type ThreadState<TEntry> = { entries: TEntry[]; hasMore: boolean; loading: boolean; error: string };

/**
 * One task's comments or audit trail, a page at a time (ProjectTaskThreadService), merged with the task's legacy
 * array. `refresh` reloads the first page (after posting, editing or deleting); `loadMore` adds the next older page.
 */
export function useProjectTaskThread<TEntry extends Comment | TaskAuditLogEntry>(
  kind: 'comments' | 'audit', projectId: string, taskId: string | null, legacy: readonly TEntry[], enabled: boolean,
): ThreadState<TEntry> & { refresh: () => void; loadMore: () => void } {
  const [loaded, setLoaded] = useState<TEntry[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const cursor = useRef<QueryDocumentSnapshot | null>(null);
  const request = useRef(0);

  const fetchPage = useCallback(async (after: QueryDocumentSnapshot | null): Promise<{ entries: TEntry[]; cursor: QueryDocumentSnapshot | null; hasMore: boolean }> => {
    if (!taskId) return { entries: [], cursor: null, hasMore: false };
    const page = kind === 'comments'
      ? await projectTaskThreadService.commentPage(projectId, taskId, after)
      : await projectTaskThreadService.auditPage(projectId, taskId, after);
    return page as { entries: TEntry[]; cursor: QueryDocumentSnapshot | null; hasMore: boolean };
  }, [kind, projectId, taskId]);

  useEffect(() => {
    if (!enabled || !taskId) return;
    const id = ++request.current;
    setLoading(true); setError('');
    void withCleanup(fetchPage(null).then((page) => {
      if (id !== request.current) return;
      cursor.current = page.cursor; setLoaded(page.entries); setHasMore(page.hasMore);
    }).catch((caught: unknown) => {
      if (id !== request.current) return;
      console.error('[useProjectTaskThread.load] Error:', caught);
      setError(kind === 'comments' ? 'Comments could not be loaded. Pull to retry.' : 'History could not be loaded.');
    }), () => { if (id === request.current) setLoading(false); });
  }, [enabled, taskId, fetchPage, version, kind]);

  useEffect(() => { setLoaded([]); setHasMore(false); cursor.current = null; }, [taskId]);

  const loadMore = useCallback(() => {
    if (loading || !hasMore) return;
    const id = ++request.current;
    setLoading(true);
    void withCleanup(fetchPage(cursor.current).then((page) => {
      if (id !== request.current) return;
      cursor.current = page.cursor; setLoaded((current) => [...current, ...page.entries]); setHasMore(page.hasMore);
    }).catch((caught: unknown) => {
      if (id !== request.current) return;
      console.error('[useProjectTaskThread.loadMore] Error:', caught);
      setError('Older entries could not be loaded. Try again.');
    }), () => { if (id === request.current) setLoading(false); });
  }, [fetchPage, hasMore, loading]);

  const refresh = useCallback(() => setVersion((value) => value + 1), []);
  return { entries: projectTaskThreadService.merge(loaded, legacy, hasMore), hasMore, loading, error, refresh, loadMore };
}
