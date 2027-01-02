import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner-native';
import { useFriendshipDirections } from '@/lib/hooks/useFriendshipDirections';
import { profileResourceService } from '@/lib/services/ProfileResourceService';
import { relationshipRequestResourceService } from '@/lib/services/RelationshipRequestResourceService';
import { relationshipResourceService } from '@/lib/services/RelationshipResourceService';
import { RelationshipService, type FriendshipDirection } from '@/lib/services/RelationshipService';

const relationshipService = RelationshipService.getInstance();

export type FriendshipAction = 'add' | 'cancel' | 'accept' | 'decline';

const NEXT_DIRECTION: Record<FriendshipAction, FriendshipDirection> = { add: 'outgoing', cancel: 'none', accept: 'accepted', decline: 'none' };
const FAILURES: Record<FriendshipAction, string> = {
  add: 'Could not send the friend request. Please try again.',
  cancel: 'Could not cancel the friend request. Please try again.',
  accept: 'Could not accept the friend request. Please try again.',
  decline: 'Could not decline the friend request. Please try again.',
};

/**
 * Where the signed-in member stands with other people, and the friend and follow actions for a row in a list of
 * people. Pass an empty id to load nothing. Answers are null while they are not known, so no button is a guess.
 */
export function useMyRelationships(viewerId: string) {
  const { getDirection, setDirection, reload: reloadDirections, hasError } = useFriendshipDirections(viewerId);
  const [followingIds, setFollowingIds] = useState<ReadonlySet<string> | null>(null);
  const [busyIds, setBusyIds] = useState<ReadonlySet<string>>(new Set());
  const busyRef = useRef(new Set<string>());
  const requestRef = useRef(0);

  const loadFollowing = useCallback(async (): Promise<void> => {
    const request = ++requestRef.current;
    if (!viewerId) return;
    try {
      const ids = await relationshipService.getFollowingIds(viewerId);
      if (requestRef.current === request) setFollowingIds(ids);
    } catch (error: unknown) {
      console.error('[useMyRelationships.loadFollowing] Error:', error);
    }
  }, [viewerId]);

  useEffect(() => {
    setFollowingIds(null);
    void loadFollowing();
    return () => { requestRef.current += 1; };
  }, [loadFollowing]);

  const reload = useCallback(async (): Promise<void> => {
    await Promise.all([reloadDirections(), loadFollowing()]);
  }, [loadFollowing, reloadDirections]);

  /** One change at a time for each person. */
  const run = async (userId: string, work: () => Promise<void>, failure: string): Promise<void> => {
    if (!viewerId || userId === viewerId || busyRef.current.has(userId)) return;
    busyRef.current.add(userId);
    setBusyIds(new Set(busyRef.current));
    try {
      await work();
      relationshipRequestResourceService.invalidate();
      relationshipResourceService.invalidateAll();
    } catch (error: unknown) {
      console.error('[useMyRelationships.run] Error:', error);
      toast.error(failure);
      // The other person may have answered meanwhile.
      void reload();
    } finally {
      busyRef.current.delete(userId);
      setBusyIds(new Set(busyRef.current));
    }
  };

  const changeFriendship = (userId: string, action: FriendshipAction): Promise<void> => run(userId, async () => {
    if (action === 'add') await relationshipService.sendFriendRequest(viewerId, userId);
    else if (action === 'cancel') await relationshipService.cancelPendingFriendRequest(viewerId, userId);
    else await relationshipService.respondToFriendRequest(userId, viewerId, action);
    setDirection(userId, NEXT_DIRECTION[action]);
    if (action !== 'add') relationshipRequestResourceService.removeUserFromCachedRequests(userId);
    if (action === 'accept') await profileResourceService.adjustOwnStats(viewerId, { friends: 1 });
  }, FAILURES[action]);

  const changeFollowing = (userId: string, shouldFollow: boolean): Promise<void> => run(userId, async () => {
    await relationshipService.setFollowing(viewerId, userId, shouldFollow);
    requestRef.current += 1;
    setFollowingIds((current) => {
      const next = new Set(current ?? []);
      if (shouldFollow) next.add(userId);
      else next.delete(userId);
      return next;
    });
    await profileResourceService.adjustOwnStats(viewerId, { following: shouldFollow ? 1 : -1 });
  }, shouldFollow ? 'Could not follow. Please try again.' : 'Could not unfollow. Please try again.');

  return {
    getDirection,
    /** Null while it is not known. */
    isFollowing: (userId: string): boolean | null => followingIds?.has(userId) ?? null,
    isBusy: (userId: string): boolean => busyIds.has(userId),
    hasError,
    reload,
    changeFriendship,
    changeFollowing,
  };
}
