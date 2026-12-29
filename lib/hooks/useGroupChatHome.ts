import { useCallback, useEffect, useState } from 'react';
import { groupChatService } from '@/lib/services/GroupChatService';
import type { GroupChatHome } from '@/lib/types/groupChat';

type GroupChatHomeState = {
  home: GroupChatHome | null;
  /** The server did not answer and nothing was saved on the phone. */
  hasFailed: boolean;
  retry: () => void;
};

/** What this person may do in a Community's chats: the copy on the phone at once, then the server's. Pass '' to skip. */
export function useGroupChatHomeState(communityId: string): GroupChatHomeState {
  const [loaded, setLoaded] = useState<GroupChatHome | null>(null);
  const [failedFor, setFailedFor] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!communityId) return;
    let isCurrent = true;
    setFailedFor('');
    void groupChatService.getCachedHome(communityId).then((home) => {
      if (isCurrent && home) setLoaded((current) => (current?.communityId === communityId ? current : home));
    });
    groupChatService.loadHome(communityId).then((home) => {
      if (isCurrent) setLoaded(home);
    }).catch((error: unknown) => {
      // Offline or refused: what was saved stays, and the server checks every change itself.
      console.warn('[useGroupChatHome] Error:', error instanceof Error ? error.message : 'Unknown error');
      if (isCurrent) setFailedFor(communityId);
    });
    return () => { isCurrent = false; };
  }, [attempt, communityId]);

  const home = loaded?.communityId === communityId ? loaded : null;
  return {
    home,
    hasFailed: !home && failedFor !== '' && failedFor === communityId,
    retry: useCallback(() => setAttempt((current) => current + 1), []),
  };
}

/** The same, for screens that only need the answer when it is there. */
export function useGroupChatHome(communityId: string): GroupChatHome | null {
  return useGroupChatHomeState(communityId).home;
}
