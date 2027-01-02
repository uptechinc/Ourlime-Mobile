import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner-native';
import { RelationshipService } from '@/lib/services/RelationshipService';
import { withCleanup } from '@/lib/utils/withCleanup';

const relationshipService = RelationshipService.getInstance();

export type BusinessChatBlock = { isBlockedByMe: boolean; isBlockedByOther: boolean; isBusy: boolean; setBlocked: (isBlocked: boolean) => Promise<void> };

/** Whether one of the two blocked the other, and blocking from this chat. */
export function useBusinessChatBlock(userId: string, peerId: string, peerName: string): BusinessChatBlock {
  const [state, setState] = useState({ isBlockedByMe: false, isBlockedByOther: false });
  const [isBusy, setIsBusy] = useState(false);

  useEffect(() => {
    if (!userId || !peerId) return;
    let isCurrent = true;
    void relationshipService.checkBlockStatus(userId, peerId).then((status) => { if (isCurrent) setState(status); });
    return () => { isCurrent = false; };
  }, [peerId, userId]);

  return {
    ...state,
    isBusy,
    setBlocked: useCallback(async (isBlocked: boolean) => {
      setIsBusy(true);
      await withCleanup((isBlocked ? relationshipService.blockUserFirestore(userId, peerId) : relationshipService.unblockUserFirestore(userId, peerId)).then(() => {
        setState((current) => ({ ...current, isBlockedByMe: isBlocked }));
        toast.success(`${peerName} is ${isBlocked ? 'blocked' : 'unblocked'}`);
      }, (error: unknown) => {
        console.error('[useBusinessChatBlock.setBlocked] Error:', error instanceof Error ? error.message : 'Unknown error');
        toast.error(`Could not ${isBlocked ? 'block' : 'unblock'}. Please try again.`);
      }), () => setIsBusy(false));
    }, [peerId, peerName, userId]),
  };
}
