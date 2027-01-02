import { useMemo, useState } from 'react';
import { useRouter } from 'expo-router';
import { toast } from 'sonner-native';
import { useGroupChat, useGroupChatMembers } from '@/lib/hooks/useGroupChat';
import { useGroupChatHomeState } from '@/lib/hooks/useGroupChatHome';
import { useMuteClock } from '@/lib/hooks/useMuteClock';
import { describeKept, describeSkipped, peopleCount } from '@/lib/messaging/groupChatText';
import { removablePeople } from '@/lib/messaging/groupMembers';
import { isMuteActive } from '@/lib/messaging/muteState';
import { CommunityService } from '@/lib/services/CommunityService';
import { groupChatResourceService } from '@/lib/services/GroupChatResourceService';
import { groupChatErrorMessage, groupChatService } from '@/lib/services/GroupChatService';
import type { GroupChat, GroupChatMember, GroupChatNotifyFor, GroupChatPerson, GroupChatRole, GroupChatSettingsInput } from '@/lib/types/groupChat';

/** The live copy follows a confirmed change a moment later; until then the change stays shown. */
const LIVE_COPY_DELAY_MS = 2_000;

type Overrides<TValue> = { [userId: string]: TValue };

/** Everything the chat info screen shows and does. Changes show at once; a refusal puts them back with a toast. */
export function useGroupChatInfo(chatId: string, viewerId: string) {
  const router = useRouter();
  const state = useGroupChat(chatId, viewerId);
  const { members: savedMembers, isLoading: isLoadingMembers, errorMessage: membersError } = useGroupChatMembers(state.status === 'missing' ? '' : chatId);
  const { home, hasFailed: hasHomeFailed, retry: reloadHome } = useGroupChatHomeState(state.chat?.communityId ?? '');
  const [settings, setSettings] = useState<GroupChatSettingsInput>({});
  // null: removed, waiting for the server.
  const [roles, setRoles] = useState<Overrides<GroupChatRole | null>>({});
  const mutedUntil = state.row?.mutedUntil ?? 0;
  const now = useMuteClock([mutedUntil]);

  const chat = useMemo<GroupChat | null>(() => (state.chat ? { ...state.chat, ...settings } : null), [settings, state.chat]);
  const members = useMemo(() => savedMembers
    // Where the list is hidden, people who are not admins see the admins and themselves.
    .filter((member) => roles[member.userId] !== null && (state.canSeeMembers || member.role === 'admin' || member.userId === viewerId))
    .map((member): GroupChatMember => ({ ...member, role: roles[member.userId] ?? member.role }))
    // The person first, then admins, then by name.
    .sort((left, right) => Number(right.userId === viewerId) - Number(left.userId === viewerId) || Number(right.role === 'admin') - Number(left.role === 'admin') || left.name.localeCompare(right.name)), [roles, savedMembers, state.canSeeMembers, viewerId]);
  const removable = useMemo(() => removablePeople(members, viewerId, home), [home, members, viewerId]);

  const forgetSettings = (changes: GroupChatSettingsInput): void => setSettings((current) => {
    const next = { ...current };
    (Object.keys(changes) as (keyof GroupChatSettingsInput)[]).forEach((field) => { if (next[field] === changes[field]) delete next[field]; });
    return next;
  });
  const forgetRoles = (userIds: readonly string[]): void => setRoles((current) => {
    const next = { ...current };
    userIds.forEach((userId) => { delete next[userId]; });
    return next;
  });

  /** Rejects when refused, for the edit sheet, which shows the reason itself. */
  const saveSettings = async (changes: GroupChatSettingsInput): Promise<void> => {
    setSettings((current) => ({ ...current, ...changes }));
    try {
      await groupChatService.call<'update'>({ action: 'update', chatId, settings: changes });
      setTimeout(() => forgetSettings(changes), LIVE_COPY_DELAY_MS);
    } catch (error: unknown) {
      forgetSettings(changes);
      throw error;
    }
  };

  const changePerson = async (member: GroupChatMember, role: GroupChatRole | null): Promise<void> => {
    setRoles((current) => ({ ...current, [member.userId]: role }));
    try {
      if (role === null) await groupChatService.call<'remove_member'>({ action: 'remove_member', chatId, userId: member.userId });
      else await groupChatService.call<'set_role'>({ action: 'set_role', chatId, userId: member.userId, role });
      setTimeout(() => forgetRoles([member.userId]), LIVE_COPY_DELAY_MS);
    } catch (error: unknown) {
      forgetRoles([member.userId]);
      toast.error(groupChatErrorMessage(error, role === null ? `Could not remove ${member.name}. Try again.` : `Could not change ${member.name}'s role. Try again.`));
    }
  };

  const run = async (change: () => Promise<unknown>, failure: string): Promise<boolean> => {
    try {
      await change();
      return true;
    } catch (error: unknown) {
      toast.error(groupChatErrorMessage(error, failure));
      return false;
    }
  };
  const nameOf = (userId: string): string => savedMembers.find((member) => member.userId === userId)?.name ?? '';
  const goToChats = (): void => router.dismissTo('/(tabs)/Chat');

  return {
    ...state,
    chat,
    members,
    /** Who this person may take out of the group. */
    removable,
    /** The Community's own record: null outside one, or until it is loaded. */
    home,
    hasHomeFailed,
    reloadHome,
    isLoadingMembers,
    membersError,
    isMuted: isMuteActive(mutedUntil, now),
    notifyFor: state.row?.notifyFor ?? 'all' as GroupChatNotifyFor,
    /** Everyone's name, also where the list is hidden: '' for somebody who left. */
    nameOf,
    myTag: savedMembers.find((member) => member.userId === viewerId)?.tag ?? '',
    saveSettings,
    changeSetting: (changes: GroupChatSettingsInput) => run(() => saveSettings(changes), 'Could not save the change. Try again.'),
    setRole: (member: GroupChatMember, role: GroupChatRole) => changePerson(member, role),
    remove: (member: GroupChatMember) => changePerson(member, null),
    removePeople: async (people: readonly GroupChatMember[]): Promise<void> => {
      if (people.length === 0) return;
      const userIds = people.map((person) => person.userId);
      setRoles((current) => ({ ...current, ...Object.fromEntries(userIds.map((userId) => [userId, null])) }));
      const isDone = await run(async () => {
        const { removed, kept } = await groupChatService.call<'remove_members'>({ action: 'remove_members', chatId, userIds });
        forgetRoles(kept);
        if (removed > 0) toast.success(`Removed ${peopleCount(removed)}.`);
        const notice = describeKept(kept, nameOf);
        if (notice) toast.warning(notice);
      }, 'Could not remove them. Try again.');
      if (isDone) setTimeout(() => forgetRoles(userIds), LIVE_COPY_DELAY_MS);
      else forgetRoles(userIds);
    },
    /** Only the Community's owner may do this. Its groups follow by themselves. */
    removeCommunityAdmin: async (member: GroupChatMember): Promise<void> => {
      const communityId = state.chat?.communityId;
      if (!communityId) return;
      if (!(await run(() => CommunityService.getInstance().updateMemberRole(communityId, member.userId, 'member'), `Could not change ${member.name}'s role. Try again.`))) return;
      toast.success(`${member.name} is no longer a Community admin.`);
      reloadHome();
    },
    isPinned: state.row?.isPinned === true,
    setPinned: (isPinned: boolean) => run(() => groupChatResourceService.setPreferences([chatId], { isPinned }), isPinned ? 'Could not pin the group. Try again.' : 'Could not unpin the group. Try again.'),
    mute: (until: number) => run(() => groupChatResourceService.setPreferences([chatId], { mutedUntil: until }), 'Could not change notifications. Try again.'),
    /** Choosing which messages to hear about also ends a mute. */
    setNotifyFor: (notifyFor: GroupChatNotifyFor) => run(() => groupChatResourceService.setPreferences([chatId], { notifyFor, mutedUntil: 0 }), 'Could not change notifications. Try again.'),
    setMyTag: (tag: string) => run(() => groupChatService.call<'set_my_tag'>({ action: 'set_my_tag', chatId, tag }), 'Your tag was not saved. Try again.'),
    shareHistory: async (member: GroupChatMember, count: number): Promise<void> => {
      if (await run(() => groupChatService.call<'share_history'>({ action: 'share_history', chatId, userId: member.userId, count }), 'The messages were not shared. Try again.')) toast.success(`${member.name} can see earlier messages now.`);
    },
    unlink: async (): Promise<void> => {
      if (await run(() => groupChatService.call<'unlink_group'>({ action: 'unlink_group', chatId }), 'The group was not taken out. Try again.')) toast.success(`${chat?.name ?? 'The group'} is on its own now.`);
    },
    addPeople: async (people: GroupChatPerson[]): Promise<void> => {
      if (people.length === 0) return;
      const nameById = new Map(people.map((person) => [person.userId, person.name]));
      await run(async () => {
        const { added, skipped } = await groupChatService.call<'add_members'>({ action: 'add_members', chatId, userIds: people.map((person) => person.userId) });
        if (added > 0) toast.success(`Added ${peopleCount(added)}.`);
        const notice = describeSkipped(skipped, (userId) => nameById.get(userId) ?? '');
        if (notice) toast.warning(notice);
      }, 'Could not add them. Try again.');
    },
    clearChat: async (): Promise<void> => {
      const isDone = await run(() => groupChatResourceService.clearChat(chatId, state.row?.lastActivityAt ?? Date.now()), 'Could not clear the chat. Try again.');
      if (isDone) toast.success('Chat cleared.');
    },
    leave: async (): Promise<void> => {
      if (await run(() => groupChatResourceService.leaveChat(chatId), 'Could not leave the group. Try again.')) goToChats();
    },
    deleteChat: async (): Promise<void> => {
      if (await run(() => groupChatService.call<'delete_chat'>({ action: 'delete_chat', chatId }), 'Could not delete the group. Try again.')) goToChats();
    },
  };
}

export type GroupChatInfoState = ReturnType<typeof useGroupChatInfo>;
