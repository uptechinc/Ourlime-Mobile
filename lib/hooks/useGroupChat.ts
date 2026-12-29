import { useEffect, useMemo, useState } from 'react';
import { isMuteActive } from '@/lib/messaging/muteState';
import { useMuteClock } from '@/lib/hooks/useMuteClock';
import { groupChatLiveService } from '@/lib/services/GroupChatLiveService';
import { groupChatErrorMessage, isGroupChatRefusal } from '@/lib/services/GroupChatService';
import { useGroupChatStore } from '@/lib/store/useGroupChatStore';
import type { GroupChat, GroupChatMember, GroupChatSummary } from '@/lib/types/groupChat';

const NO_ROWS: GroupChatSummary[] = [];

type GroupChatRows = {
  /** Latest activity first; pinned and archived rows are not moved. */
  rows: GroupChatSummary[];
  /** Nothing to show yet: neither saved rows nor an answer. */
  isLoading: boolean;
  errorMessage: string | null;
  isMuted: (row: GroupChatSummary) => boolean;
};

/** The signed-in person's community chat rows. AppDataContext keeps them live. */
export function useGroupChatRows(): GroupChatRows {
  const resource = useGroupChatStore((state) => state.rows);
  const rows = resource.data ?? NO_ROWS;
  const now = useMuteClock(rows.map((row) => row.mutedUntil));
  return {
    rows,
    isLoading: resource.data === null && resource.status !== 'error',
    errorMessage: resource.error?.message ?? null,
    isMuted: (row) => isMuteActive(row.mutedUntil, now),
  };
}

type Loaded<TValue> = { key: string; value: TValue | null; errorMessage: string | null; isMissing: boolean };

export type GroupChatState = {
  chat: GroupChat | null;
  row: GroupChatSummary | null;
  /** missing: this person is not in the chat, or it was deleted. */
  status: 'loading' | 'ready' | 'missing' | 'error';
  errorMessage: string | null;
  isAdmin: boolean;
  canSend: boolean;
  canEditInfo: boolean;
  canAddPeople: boolean;
  /** May share the invite link and see it. */
  canInvite: boolean;
  /** False where only admins are listed. */
  canSeeMembers: boolean;
};

/** One chat with this person's own row, live. */
export function useGroupChat(chatId: string, userId: string): GroupChatState {
  const [chat, setChat] = useState<Loaded<GroupChat> | null>(null);
  const [extraRow, setExtraRow] = useState<Loaded<GroupChatSummary> | null>(null);
  const listedRow = useGroupChatStore((state) => state.rows.data?.find((row) => row.chatId === chatId) ?? null);
  const isListed = listedRow !== null;

  useEffect(() => {
    if (!chatId) return;
    let isCurrent = true;
    void groupChatLiveService.getCachedChat(chatId).then((cached) => {
      if (isCurrent && cached) setChat((current) => (current?.key === chatId ? current : { key: chatId, value: cached, errorMessage: null, isMissing: false }));
    });
    const unsubscribe = groupChatLiveService.subscribeChat(chatId, (value) => {
      if (isCurrent) setChat({ key: chatId, value, errorMessage: null, isMissing: value === null });
    }, (error) => {
      if (!isCurrent) return;
      const isMissing = isGroupChatRefusal(error);
      setChat((current) => ({
        key: chatId,
        value: !isMissing && current?.key === chatId ? current.value : null,
        errorMessage: groupChatErrorMessage(error, 'Could not load this group.'),
        isMissing,
      }));
    });
    return () => {
      isCurrent = false;
      unsubscribe();
    };
  }, [chatId]);

  // The list holds the latest 200 rows; an older chat, or one just joined, is read by itself.
  useEffect(() => {
    if (!chatId || !userId || isListed) return;
    return groupChatLiveService.subscribeRow(userId, chatId, (value) => {
      setExtraRow({ key: chatId, value, errorMessage: null, isMissing: value === null });
    }, (error) => setExtraRow({ key: chatId, value: null, errorMessage: groupChatErrorMessage(error, 'Could not load this group.'), isMissing: isGroupChatRefusal(error) }));
  }, [chatId, isListed, userId]);

  const currentChat = chat?.key === chatId ? chat : null;
  const currentRow = extraRow?.key === chatId ? extraRow : null;
  const row = listedRow ?? currentRow?.value ?? null;
  const value = currentChat?.value ?? null;
  const isMissing = currentChat?.isMissing === true || (!isListed && currentRow?.isMissing === true);
  const errorMessage = currentChat?.errorMessage ?? (isListed ? null : currentRow?.errorMessage ?? null);
  const isAdmin = row?.role === 'admin';
  const isAllowed = (who: 'all' | 'admins' | undefined): boolean => isAdmin || who === 'all';
  return {
    chat: value,
    row,
    status: isMissing ? 'missing' : value && row ? 'ready' : errorMessage ? 'error' : 'loading',
    errorMessage: isMissing ? null : errorMessage,
    isAdmin,
    canSend: isAllowed(value?.whoCanSend),
    canEditInfo: isAllowed(value?.whoCanEdit),
    canAddPeople: isAllowed(value?.whoCanAdd),
    canInvite: isAllowed(value?.whoCanInvite),
    canSeeMembers: isAdmin || !value?.hidesMembers,
  };
}

type GroupChatMembersState = {
  /** By name. Empty until loaded. */
  members: GroupChatMember[];
  membersById: ReadonlyMap<string, GroupChatMember>;
  isLoading: boolean;
  errorMessage: string | null;
};

const NO_MEMBERS: GroupChatMember[] = [];

/** Everyone in the chat, live: for @names, "Read by" and chat info. Pass '' to wait. */
export function useGroupChatMembers(chatId: string): GroupChatMembersState {
  const [loaded, setLoaded] = useState<Loaded<GroupChatMember[]> | null>(null);

  useEffect(() => {
    if (!chatId) return;
    return groupChatLiveService.subscribeMembers(chatId, (value) => {
      setLoaded({ key: chatId, value, errorMessage: null, isMissing: false });
    }, (error) => setLoaded((current) => ({
      key: chatId,
      value: current?.key === chatId ? current.value : null,
      errorMessage: groupChatErrorMessage(error, 'Could not load the members.'),
      isMissing: isGroupChatRefusal(error),
    })));
  }, [chatId]);

  const current = loaded?.key === chatId ? loaded : null;
  const members = current?.value ?? NO_MEMBERS;
  const membersById = useMemo(() => new Map(members.map((member) => [member.userId, member])), [members]);
  return { members, membersById, isLoading: current === null, errorMessage: current?.errorMessage ?? null };
}
