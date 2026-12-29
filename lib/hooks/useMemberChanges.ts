import { useCallback, useEffect, useRef, useState } from 'react';
import { loadMemberChanges, type MemberChange, type MemberChangePage } from '@/lib/chat/groupMemberChanges';
import { groupChatMessageService } from '@/lib/services/GroupChatMessageService';
import { groupChatErrorMessage } from '@/lib/services/GroupChatService';

type MemberChanges = {
  /** Newest first; null until the first ones are there. */
  changes: MemberChange[] | null;
  hasOlder: boolean;
  isLoading: boolean;
  /** Why the last read failed. Reading on tries that part again. */
  errorMessage: string | null;
  loadMore: () => void;
};

/** Who joined, left, was added or removed, page by page. `clearedAt` (milliseconds): nothing from before it; null while it is not known yet. */
export function useMemberChanges(chatId: string, clearedAt: number | null): MemberChanges {
  const [loaded, setLoaded] = useState<MemberChangePage<string> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  /** An answer for an earlier chat or start is dropped. */
  const latestRead = useRef(0);

  const read = useCallback(async (shown: MemberChangePage<string> | null): Promise<void> => {
    latestRead.current += 1;
    const current = latestRead.current;
    setIsLoading(true);
    setErrorMessage(null);
    if (clearedAt === null) return;
    try {
      const page = await loadMemberChanges((cursor: string | null) => groupChatMessageService.loadSystemLines(chatId, clearedAt, cursor), shown?.cursor ?? null);
      if (current !== latestRead.current) return;
      setLoaded({ changes: [...(shown?.changes ?? []), ...page.changes], cursor: page.cursor });
    } catch (error: unknown) {
      if (current !== latestRead.current) return;
      console.error('[useMemberChanges] Error:', error);
      setErrorMessage(groupChatErrorMessage(error, 'Could not load the changes.'));
    }
    setIsLoading(false);
  }, [chatId, clearedAt]);

  useEffect(() => {
    setLoaded(null);
    void read(null);
  }, [read]);

  return {
    changes: loaded?.changes ?? null,
    hasOlder: loaded !== null && loaded.cursor !== null,
    isLoading,
    errorMessage,
    loadMore: () => { if (!isLoading) void read(loaded); },
  };
}
