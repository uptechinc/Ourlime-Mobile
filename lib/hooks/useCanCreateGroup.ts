import { useEffect, useState } from 'react';
import { groupChatService } from '@/lib/services/GroupChatService';

/** Whether this person may make groups in the Community, which also decides who may include everyone. Pass '' to skip. */
export function useCanCreateGroup(communityId: string): boolean {
  const [loaded, setLoaded] = useState<{ communityId: string; canCreate: boolean } | null>(null);

  useEffect(() => {
    if (!communityId) return;
    let isCurrent = true;
    void groupChatService.getCachedHome(communityId).then((home) => {
      if (isCurrent && home) setLoaded((current) => (current?.communityId === communityId ? current : { communityId, canCreate: home.canCreate }));
    });
    groupChatService.loadHome(communityId).then((home) => {
      if (isCurrent) setLoaded({ communityId, canCreate: home.canCreate });
    }).catch((error: unknown) => {
      // Offline or refused: what was saved stays, and the server checks the change itself.
      console.warn('[useCanCreateGroup] Error:', error instanceof Error ? error.message : 'Unknown error');
    });
    return () => { isCurrent = false; };
  }, [communityId]);

  return loaded?.communityId === communityId && loaded.canCreate;
}
