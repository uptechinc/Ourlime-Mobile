import { useCallback, useEffect, useState } from 'react';
import { CommunityService } from '@/lib/services/CommunityService';
import type { CommunityMember } from '@/lib/types/community';

const SEARCH_DELAY_MS = 300;

type Loaded = { key: string; people: CommunityMember[]; nextCursor: string | null; hasFailed: boolean };
type CommunityMembersState = { people: CommunityMember[]; isLoading: boolean; hasFailed: boolean; isLoadingMore: boolean; loadMore: () => Promise<void>; retry: () => void };

/** A Community's members, found by name, more of them while scrolling. */
export function useCommunityMembers(communityId: string, text: string): CommunityMembersState {
  const search = text.trim().replace(/^@/, '');
  const key = `${communityId}:${search}`;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    const timer = setTimeout(() => {
      CommunityService.getInstance().fetchMembers(communityId, null, search).then((page) => {
        if (isCurrent) setLoaded({ key, people: page.items, nextCursor: page.nextCursor, hasFailed: false });
      }).catch((error: unknown) => {
        console.warn('[useCommunityMembers] Error:', error instanceof Error ? error.message : 'Unknown error');
        if (isCurrent) setLoaded({ key, people: [], nextCursor: null, hasFailed: true });
      });
    }, search ? SEARCH_DELAY_MS : 0);
    return () => { isCurrent = false; clearTimeout(timer); };
  }, [attempt, communityId, key, search]);

  const current = loaded?.key === key ? loaded : null;
  const loadMore = async (): Promise<void> => {
    if (!current?.nextCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const page = await CommunityService.getInstance().fetchMembers(communityId, current.nextCursor, search);
      setLoaded((previous) => (previous?.key === key ? { ...previous, nextCursor: page.nextCursor, people: [...new Map([...previous.people, ...page.items].map((person) => [person.userId, person])).values()] } : previous));
    } catch (error: unknown) {
      // The end of the list is reached again on the next scroll, which tries once more.
      console.warn('[useCommunityMembers.loadMore] Error:', error instanceof Error ? error.message : 'Unknown error');
    }
    setIsLoadingMore(false);
  };
  const retry = useCallback(() => { setLoaded(null); setAttempt((count) => count + 1); }, []);
  return { people: current?.people ?? [], isLoading: current === null, hasFailed: current?.hasFailed === true, isLoadingMore, loadMore, retry };
}
