import { useCallback, useEffect, useRef, useState } from 'react';
import { appendUnique } from '@/lib/helpers/galleryItems';
import { relationshipDataService } from '@/lib/services/RelationshipDataService';
import type { RelationshipHubUser } from '@/lib/types/relationshipHub';

type ConnectionsState = { items: RelationshipHubUser[]; nextCursor: string | null; status: 'loading' | 'ready' | 'error' };

const LOADING_STATE: ConnectionsState = { items: [], nextCursor: null, status: 'loading' };
const SEARCH_DELAY_MS = 300;

/**
 * The followers of any member, or the people they follow. Kept on the screen only: the shared relationship store holds
 * the signed-in member's own lists.
 */
export function useProfileConnections(ownerId: string, section: 'followers' | 'following', search: string, refreshKey: number) {
  const [state, setState] = useState<ConnectionsState>(LOADING_STATE);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [term, setTerm] = useState('');
  const requestRef = useRef(0);

  useEffect(() => {
    const timeout = setTimeout(() => setTerm(search.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timeout);
  }, [search]);

  const load = useCallback(async (): Promise<void> => {
    const request = ++requestRef.current;
    setState(LOADING_STATE);
    try {
      const page = await relationshipDataService.getHubPage(ownerId, section, { search: term });
      if (requestRef.current === request) setState({ items: page.items, nextCursor: page.hasMore ? page.nextCursor : null, status: 'ready' });
    } catch (error: unknown) {
      console.error('[useProfileConnections.load] Error:', error);
      if (requestRef.current === request) setState({ items: [], nextCursor: null, status: 'error' });
    }
  }, [ownerId, section, term]);

  useEffect(() => {
    void load();
    return () => { requestRef.current += 1; };
  }, [load, refreshKey]);

  /** Loads the next page. Throws when it cannot be loaded. */
  const loadMore = async (): Promise<void> => {
    if (!state.nextCursor || isLoadingMore) return;
    const request = requestRef.current;
    setIsLoadingMore(true);
    try {
      const page = await relationshipDataService.getHubPage(ownerId, section, { cursor: state.nextCursor, search: term });
      if (requestRef.current === request) setState((current) => ({ ...current, items: appendUnique(current.items, page.items), nextCursor: page.hasMore ? page.nextCursor : null }));
    } finally {
      setIsLoadingMore(false);
    }
  };

  // A search that was just cleared still holds the old matches until the full list is read again.
  const isClearing = term !== '' && !search.trim();
  return { ...state, status: isClearing ? 'loading' as const : state.status, hasMore: state.nextCursor !== null, isLoadingMore, load, loadMore };
}
