import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner-native';
import { LatestChoiceSaver } from '@/lib/helpers/latestChoice';
import { limeService } from '@/lib/services/LimeService';
import { LimeResourceService } from '@/lib/services/LimeResourceService';
import { RelationshipService } from '@/lib/services/RelationshipService';

const relationshipService = RelationshipService.getInstance();
const limeResourceService = LimeResourceService.getInstance();

/** Who the viewer follows, and following or unfollowing a creator. The button changes at once and goes back if saving fails. */
export function useCreatorFollows(viewerId: string) {
  const [loadedIds, setLoadedIds] = useState<ReadonlySet<string>>(new Set());
  // The viewer's own taps win over a list that arrives later.
  const [choices, setChoices] = useState<ReadonlyMap<string, boolean>>(new Map());
  // Creators whose choice is being saved here: a change reported meanwhile may be an earlier tap's.
  const savingRef = useRef(new Set<string>());
  const saverRef = useRef<LatestChoiceSaver | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadedIds(new Set());
    setChoices(new Map());
    saverRef.current = new LatestChoiceSaver((creatorId, shouldFollow) => shouldFollow
      ? limeService.followUser(viewerId, creatorId)
      : limeService.unfollowUser(viewerId, creatorId));
    if (!viewerId) return;
    relationshipService.getFollowingIds(viewerId).then((ids) => {
      if (!cancelled) setLoadedIds(ids);
    }).catch((error: unknown) => {
      console.error('[useCreatorFollows] Error:', error);
    });
    return () => {
      cancelled = true;
    };
  }, [viewerId]);

  // Followed or unfollowed elsewhere, such as on the creator's profile opened from here.
  useEffect(() => relationshipService.subscribeToFollowChanges(({ followerId, followeeId, following }) => {
    if (followerId !== viewerId || savingRef.current.has(followeeId)) return;
    setChoices((previous) => new Map(previous).set(followeeId, following));
  }), [viewerId]);

  const isFollowing = useCallback(
    (creatorId: string): boolean => choices.get(creatorId) ?? loadedIds.has(creatorId),
    [choices, loadedIds],
  );

  const toggleFollow = useCallback(async (creatorId: string, currentlyFollowing: boolean): Promise<void> => {
    const saver = saverRef.current;
    if (!viewerId || !saver || !creatorId || creatorId === viewerId) return;
    savingRef.current.add(creatorId);
    setChoices((previous) => new Map(previous).set(creatorId, !currentlyFollowing));
    const result = await saver.choose(creatorId, !currentlyFollowing, currentlyFollowing);
    if (!result) return;
    savingRef.current.delete(creatorId);
    if (result.error) {
      console.error('[toggleFollow] Error:', result.error);
      setChoices((previous) => new Map(previous).set(creatorId, result.stored));
      toast.error('Could not update follow status. Please try again.');
    }
    if (result.stored !== currentlyFollowing) {
      // Keeps the Limes tab's Follow buttons the same as here.
      await limeResourceService.patchFollowing({ userId: viewerId, scope: 'forYou' }, creatorId, result.stored);
    }
  }, [viewerId]);

  return { isFollowing, toggleFollow };
}
