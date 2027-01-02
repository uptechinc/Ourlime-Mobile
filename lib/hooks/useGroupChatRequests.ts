import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { toast } from 'sonner-native';
import { peopleCount } from '@/lib/messaging/groupChatText';
import { groupChatErrorMessage, groupChatService } from '@/lib/services/GroupChatService';
import type { GroupChatRequest } from '@/lib/types/groupChat';

const NONE: GroupChatRequest[] = [];

type GroupChatRequests = {
  requests: GroupChatRequest[];
  isLoading: boolean;
  errorMessage: string | null;
  reload: () => Promise<void>;
  /** Answers whether it was saved. */
  review: (request: GroupChatRequest, approve: boolean) => Promise<boolean>;
  /** Lets in everyone who waits. Answers how many could not be let in. */
  approveAll: () => Promise<number>;
  isApprovingAll: boolean;
};

/** How often a chat that stays open looks for new requests. */
const REFRESH_MS = 60_000;

/** Who asked to join a chat, for its admins. Pass '' to load nothing; `isLive` looks again while the screen stays open. */
export function useGroupChatRequests(chatId: string, isLive = false): GroupChatRequests {
  const [loaded, setLoaded] = useState<{ chatId: string; requests: GroupChatRequest[]; errorMessage: string | null } | null>(null);

  const [isApprovingAll, setIsApprovingAll] = useState(false);
  const reload = useCallback(async (): Promise<void> => {
    if (!chatId) return;
    try {
      const { requests } = await groupChatService.call<'requests'>({ action: 'requests', chatId });
      setLoaded({ chatId, requests, errorMessage: null });
    } catch (error: unknown) {
      setLoaded((current) => ({ chatId, requests: current?.chatId === chatId ? current.requests : NONE, errorMessage: groupChatErrorMessage(error, 'Could not load the requests.') }));
    }
  }, [chatId]);
  useEffect(() => { void reload(); }, [reload]);
  // The requests are server-only, so there is nothing to listen to: ask again every minute and when the app comes back.
  useEffect(() => {
    if (!isLive || !chatId) return undefined;
    const timer = setInterval(() => { if (AppState.currentState === 'active') void reload(); }, REFRESH_MS);
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') void reload(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [chatId, isLive, reload]);

  const current = loaded?.chatId === chatId ? loaded : null;
  return {
    requests: current?.requests ?? NONE,
    isLoading: chatId !== '' && current === null,
    errorMessage: current?.errorMessage ?? null,
    reload,
    review: async (request, approve) => {
      setLoaded((state) => (state ? { ...state, requests: state.requests.filter((entry) => entry.userId !== request.userId) } : state));
      try {
        await groupChatService.call<'review_request'>({ action: 'review_request', chatId, userId: request.userId, approve });
        // A list asked for before this answer was saved still has them.
        setLoaded((state) => (state ? { ...state, requests: state.requests.filter((entry) => entry.userId !== request.userId) } : state));
        return true;
      } catch (error: unknown) {
        setLoaded((state) => (state ? { ...state, requests: [request, ...state.requests.filter((entry) => entry.userId !== request.userId)] } : state));
        toast.error(groupChatErrorMessage(error, 'Could not answer the request. Try again.'));
        return false;
      }
    },
    isApprovingAll,
    approveAll: async () => {
      const waiting = current?.requests ?? NONE;
      setIsApprovingAll(true);
      let failure: unknown = null;
      let failed = 0;
      // One after the other: they all change the same group.
      for (const request of waiting) {
        try {
          await groupChatService.call<'review_request'>({ action: 'review_request', chatId, userId: request.userId, approve: true });
        } catch (error: unknown) {
          failure = error;
          failed += 1;
        }
      }
      if (failed < waiting.length) toast.success(`Let in ${peopleCount(waiting.length - failed)}.`);
      if (failure) {
        console.error('[useGroupChatRequests.approveAll] Error:', failure);
        toast.error(groupChatErrorMessage(failure, 'Not everyone was let in. Try again.'));
      }
      await reload();
      setIsApprovingAll(false);
      return failed;
    },
  };
}
