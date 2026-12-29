import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { RelationshipService, type FriendshipDirection } from '@/lib/services/RelationshipService';

const relationshipService = RelationshipService.getInstance();

type FriendshipDirectionsState = {
  viewerId: string;
  status: 'loading' | 'ready' | 'error';
  directions: ReadonlyMap<string, FriendshipDirection>;
};

/** Where the viewer stands with everyone they have a friendship or request with; read again each time the screen is opened. */
export function useFriendshipDirections(viewerId: string) {
  const [state, setState] = useState<FriendshipDirectionsState>({ viewerId, status: 'loading', directions: new Map() });
  const requestIdRef = useRef(0);

  const reload = useCallback(async (): Promise<void> => {
    if (!viewerId) return;
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    try {
      const directions = await relationshipService.getFriendshipDirections(viewerId);
      if (requestIdRef.current === requestId) setState({ viewerId, status: 'ready', directions });
    } catch (error: unknown) {
      console.error('[useFriendshipDirections.reload] Error:', error);
      // Keep the last known answers when there are some; they are better than none.
      if (requestIdRef.current === requestId) {
        setState((current) => current.viewerId === viewerId && current.status === 'ready' ? current : { viewerId, status: 'error', directions: new Map() });
      }
    }
  }, [viewerId]);

  useFocusEffect(useCallback(() => { void reload(); }, [reload]));

  /** Records a change the viewer just made, and drops any read that started before it. */
  const setDirection = useCallback((userId: string, direction: FriendshipDirection): void => {
    requestIdRef.current += 1;
    setState((current) => ({ ...current, directions: new Map(current.directions).set(userId, direction) }));
  }, []);

  /** Null while it is not known, so a screen never offers "Add Friend" on a guess. */
  const getDirection = useCallback((userId: string): FriendshipDirection | null => {
    const known = state.viewerId === viewerId ? state.directions.get(userId) : undefined;
    return known ?? (state.viewerId === viewerId && state.status === 'ready' ? 'none' : null);
  }, [state, viewerId]);

  return { getDirection, setDirection, reload, hasError: state.viewerId === viewerId && state.status === 'error' };
}
