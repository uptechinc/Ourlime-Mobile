import { useRef, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { getFunctions } from 'firebase/functions';
import { app, auth } from '@/lib/firebaseConfig';
import { nativeSessionService } from '@/lib/services/NativeSessionService';
import { PROJECT_TASK_SEARCH_PROJECT_LIMIT } from '@/lib/types/projectTaskSearch';
import type { ProjectTaskSearchHit, ProjectTaskSearchInput, ProjectTaskSearchPage } from '@/lib/types/projectTaskSearch';

export function useProjectTaskSearch(projectIds: readonly string[]) {
  const [query, setQuery] = useState('');
  const [request, setRequest] = useState<ProjectTaskSearchInput | null>(null);
  const [items, setItems] = useState<ProjectTaskSearchHit[]>([]);
  const [cursor, setCursor] = useState<ProjectTaskSearchPage['cursor']>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [searched, setSearched] = useState(false);
  const running = useRef(false);

  async function search(input: ProjectTaskSearchInput) {
    if (running.current) return;
    running.current = true;
    setWorking(true);
    setError('');
    if (!input.cursor) {
      setItems([]);
      setCursor(null);
      setSearched(false);
    }
    setRequest(input);
    try {
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('Sign in to search your tasks.');
      await nativeSessionService.ensure(uid);
      const result = await httpsCallable<ProjectTaskSearchInput, ProjectTaskSearchPage>(getFunctions(app), 'searchProjectTasks')(input);
      nativeSessionService.assertOwner(uid);
      setItems((current) => input.cursor ? [...current, ...result.data.items] : result.data.items);
      setCursor(result.data.cursor);
      setSearched(true);
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : 'Tasks could not be searched.');
    } finally {
      running.current = false;
      setWorking(false);
    }
  }

  function handleSearch() {
    const term = query.trim();
    if (term.length < 2 || !projectIds.length) return;
    void search({ term, projectIds: projectIds.slice(0, PROJECT_TASK_SEARCH_PROJECT_LIMIT) });
  }

  return {
    query, setQuery: (value: string) => { setQuery(value); setItems([]); setCursor(null); setSearched(false); setError(''); },
    items, working, searched, error, hasMore: cursor !== null, limited: projectIds.length > PROJECT_TASK_SEARCH_PROJECT_LIMIT,
    handleSearch,
    loadMore: () => { if (request && cursor) void search({ ...request, cursor }); },
  };
}
