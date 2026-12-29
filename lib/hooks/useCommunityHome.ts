import { useCallback, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { toast } from 'sonner-native';
import { useGroupChatRows } from '@/lib/hooks/useGroupChat';
import { useMuteClock } from '@/lib/hooks/useMuteClock';
import type { CommunityChatItem } from '@/lib/messaging/chatList';
import { chatsOfViewer, communityHomeRows, type CommunityHomeRow } from '@/lib/messaging/communityHome';
import { describeSkipped, peopleCount } from '@/lib/messaging/groupChatText';
import { groupChatRoute } from '@/lib/navigation/groupChatRoutes';
import { communityMuteService } from '@/lib/services/CommunityMuteService';
import { groupChatErrorMessage, groupChatService } from '@/lib/services/GroupChatService';
import type { GroupChatHome, GroupChatListItem, GroupChatPerson } from '@/lib/types/groupChat';

type Loaded = { communityId: string; home: GroupChatHome | null; errorMessage: string | null };

export type CommunityHomeState = {
  home: GroupChatHome | null;
  rows: CommunityHomeRow[];
  mine: CommunityChatItem[];
  announcementsChatId: string;
  isEveryChatMuted: boolean;
  /** Nothing to show yet. */
  isLoading: boolean;
  isRefreshing: boolean;
  errorMessage: string | null;
  /** The chat whose Join button is working. */
  busyChatId: string;
  refresh: () => Promise<void>;
  join: (chat: GroupChatListItem) => Promise<void>;
  cancelRequest: (chat: GroupChatListItem) => Promise<void>;
  addPeople: (people: GroupChatPerson[]) => Promise<void>;
  muteAll: (mutedUntil: number) => Promise<void>;
};

/** One Community's chats: the copy on the phone at once, then the server's, with live unread counts. */
export function useCommunityHome(communityId: string): CommunityHomeState {
  const router = useRouter();
  const { rows: liveRows } = useGroupChatRows();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [busyChatId, setBusyChatId] = useState('');
  const latestRequest = useRef(0);
  const current = loaded?.communityId === communityId ? loaded : null;
  const home = current?.home ?? null;

  const load = useCallback(async (): Promise<void> => {
    if (!communityId) return;
    const request = latestRequest.current + 1;
    latestRequest.current = request;
    try {
      const fresh = await groupChatService.loadHome(communityId);
      if (latestRequest.current === request) setLoaded({ communityId, home: fresh, errorMessage: null });
    } catch (error: unknown) {
      if (latestRequest.current !== request) return;
      const errorMessage = groupChatErrorMessage(error, 'Could not load the groups.');
      setLoaded((previous) => ({ communityId, home: previous?.communityId === communityId ? previous.home : null, errorMessage }));
    }
  }, [communityId]);

  // Again whenever the screen is shown: chats may have been joined, left or made on the screens above it.
  useFocusEffect(useCallback(() => {
    let isActive = true;
    void groupChatService.getCachedHome(communityId).then((cached) => {
      if (isActive && cached) setLoaded((previous) => (previous?.communityId === communityId && previous.home ? previous : { communityId, home: cached, errorMessage: null }));
    });
    void load();
    return () => { isActive = false; };
  }, [communityId, load]));

  const now = useMuteClock(liveRows.filter((row) => row.communityId === communityId).map((row) => row.mutedUntil));
  const minute = Math.floor(now / 60_000);
  const mine = useMemo(() => chatsOfViewer(home, liveRows, communityId, Date.now()),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recalculated when a timed mute may have ended
    [communityId, home, liveRows, minute]);
  const rows = useMemo(() => communityHomeRows(home, mine), [home, mine]);

  const patchChat = (chatId: string, changes: Partial<GroupChatListItem>): void => {
    setLoaded((previous) => (previous?.home ? { ...previous, home: { ...previous.home, chats: previous.home.chats.map((chat) => (chat.id === chatId ? { ...chat, ...changes } : chat)) } } : previous));
  };

  return {
    home,
    rows,
    mine,
    announcementsChatId: home?.chats.find((chat) => chat.kind === 'announcements' && chat.isMember)?.id ?? mine.find((item) => item.chat.kind === 'announcements')?.chat.chatId ?? '',
    isEveryChatMuted: mine.length > 0 && mine.every((item) => item.isMuted),
    isLoading: current === null || (home === null && current.errorMessage === null),
    isRefreshing,
    errorMessage: current?.errorMessage ?? null,
    busyChatId,
    refresh: async () => {
      setIsRefreshing(true);
      await load();
      setIsRefreshing(false);
    },
    join: async (chat) => {
      if (busyChatId) return;
      setBusyChatId(chat.id);
      try {
        const { status } = await groupChatService.call<'join'>({ action: 'join', chatId: chat.id });
        if (status === 'joined') {
          patchChat(chat.id, { isMember: true, viewerRole: 'member', hasRequested: false });
          router.push(groupChatRoute(chat.id));
        } else {
          patchChat(chat.id, { hasRequested: true });
          toast.success(`Asked to join ${chat.name}. A group admin will answer.`);
        }
      } catch (error: unknown) {
        toast.error(groupChatErrorMessage(error, 'Could not join the group. Try again.'));
      }
      setBusyChatId('');
    },
    cancelRequest: async (chat) => {
      patchChat(chat.id, { hasRequested: false });
      try {
        await groupChatService.call<'cancel_request'>({ action: 'cancel_request', chatId: chat.id });
      } catch (error: unknown) {
        patchChat(chat.id, { hasRequested: true });
        toast.error(groupChatErrorMessage(error, 'Could not cancel the request. Try again.'));
      }
    },
    addPeople: async (people) => {
      if (people.length === 0) return;
      const nameById = new Map(people.map((person) => [person.userId, person.name]));
      try {
        const { added, skipped } = await groupChatService.call<'add_community_members'>({ action: 'add_community_members', communityId, userIds: people.map((person) => person.userId) });
        if (added > 0) toast.success(`Added ${peopleCount(added)}.`);
        const notice = describeSkipped(skipped, (userId) => nameById.get(userId) ?? '');
        if (notice) toast.warning(notice);
        void load();
      } catch (error: unknown) {
        toast.error(groupChatErrorMessage(error, 'Could not add them. Try again.'));
      }
    },
    muteAll: async (mutedUntil) => {
      try {
        if (mutedUntil !== 0) {
          await communityMuteService.muteAll(communityId, mine, mutedUntil);
          return;
        }
        const stillMuted = await communityMuteService.unmuteAll(communityId, mine);
        if (stillMuted.length > 0) toast.success(`${stillMuted.length === 1 ? `${stillMuted[0]} stays` : `${stillMuted.length} groups stay`} muted, as you set before.`);
      } catch (error: unknown) {
        toast.error(groupChatErrorMessage(error, mutedUntil === 0 ? 'Could not unmute the groups. Try again.' : 'Could not mute the groups. Try again.'));
      }
    },
  };
}
