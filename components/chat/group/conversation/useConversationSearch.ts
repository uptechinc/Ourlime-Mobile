import { useCallback, useEffect, useState } from 'react';
import { describeGroupMessage } from '@/components/chat/group/conversation/conversationRules';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { groupChatMessageService } from '@/lib/services/GroupChatMessageService';
import { groupChatErrorMessage, groupChatService, isGroupChatOffline } from '@/lib/services/GroupChatService';
import type { GroupMessage } from '@/lib/types/groupChat';

export const SEARCH_MINIMUM = 2;
const SEARCH_DELAY_MS = 350;
const MAX_STARRED = 50;

export type ConversationSearchState = {
  /** starred: nothing is typed yet, so the starred messages are listed. */
  kind: 'starred' | 'results';
  messages: GroupMessage[];
  isLoading: boolean;
  errorMessage: string | null;
  /** No connection: only the messages on this phone were searched. */
  isLocalOnly: boolean;
  retry: () => void;
};
type Found = Pick<ConversationSearchState, 'messages' | 'errorMessage' | 'isLocalOnly'> & { key: string };

const newestFirst = (left: GroupMessage, right: GroupMessage): number => right.timestamp - left.timestamp;

/** Searching one chat. Without a connection it looks through the loaded messages instead. */
export function useConversationSearch(chatId: string, userId: string, text: string, loadedMessages: readonly GroupTimelineMessage[], starredIds: ReadonlySet<string>): ConversationSearchState {
  const [found, setFound] = useState<Found | null>(null);
  const [attempt, setAttempt] = useState(0);
  // The messages as they were when search opened; new ones arriving must not start the search again.
  const [localMessages] = useState(loadedMessages);
  const query = text.trim();
  const isSearching = query.length >= SEARCH_MINIMUM;
  const starredKey = [...starredIds].sort().join();
  const key = isSearching ? `search:${query}:${attempt}` : `starred:${starredKey}`;

  useEffect(() => {
    let isCurrent = true;
    const finish = (messages: GroupMessage[], errorMessage: string | null = null, isLocalOnly = false): void => {
      if (isCurrent) setFound({ key, messages, errorMessage, isLocalOnly });
    };
    const isReadable = (message: GroupMessage): boolean => !message.isDeletedForEveryone && !message.deletedFor?.includes(userId);
    const searchPhone = (): GroupMessage[] => localMessages.filter((message) => message.type !== 'system' && isReadable(message) && describeGroupMessage(message).toLocaleLowerCase().includes(query.toLocaleLowerCase())).sort(newestFirst);

    if (!isSearching) {
      const known = new Map(localMessages.map((message) => [message.id, message]));
      const ids = starredKey ? starredKey.split(',').slice(0, MAX_STARRED) : [];
      void Promise.all(ids.map((id) => known.get(id) ?? groupChatMessageService.loadMessage(chatId, id).catch(() => null)))
        .then((messages) => finish(messages.filter((message) => message !== null).filter(isReadable).sort(newestFirst)));
      return () => { isCurrent = false; };
    }
    const timer = setTimeout(() => {
      groupChatService.call<'search'>({ action: 'search', chatId, query }).then(({ messages }) => finish(messages.filter(isReadable)), (error: unknown) => {
        if (isGroupChatOffline(error)) { finish(searchPhone(), null, true); return; }
        console.error('[useConversationSearch.search] Error:', error);
        finish([], groupChatErrorMessage(error, 'Search did not work. Try again.'));
      });
    }, SEARCH_DELAY_MS);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [chatId, isSearching, key, localMessages, query, starredKey, userId]);

  const current = found?.key === key ? found : null;
  return {
    kind: isSearching ? 'results' : 'starred',
    messages: current?.messages ?? [],
    isLoading: current === null,
    errorMessage: current?.errorMessage ?? null,
    isLocalOnly: current?.isLocalOnly ?? false,
    retry: useCallback(() => setAttempt((count) => count + 1), []),
  };
}
