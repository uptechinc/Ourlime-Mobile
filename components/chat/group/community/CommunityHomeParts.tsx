import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Bell, BellOff, ChevronRight, Link2, MessageSquarePlus, UserPlus } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { CommunityHomeState } from '@/lib/hooks/useCommunityHome';
import { useGroupChatMembers } from '@/lib/hooks/useGroupChat';
import { useSheets } from '@/lib/hooks/useSheets';
import type { CommunityHomeRow as HomeRow } from '@/lib/messaging/communityHome';
import { peopleCount } from '@/lib/messaging/groupChatText';
import { groupChatRoute } from '@/lib/navigation/groupChatRoutes';
import MuteSheet from '../info/MuteSheet';
import QuickActions, { type QuickAction } from '../info/QuickActions';
import RequestsSheet from '../info/RequestsSheet';
import SectionLabel from '../info/SectionLabel';
import InviteLinkSheet from '../invite/InviteLinkSheet';
import PeoplePickerSheet from '../invite/PeoplePickerSheet';
import ChatRow from '../list/ChatRow';
import CreateGroupChatSheet from './CreateGroupChatSheet';
import JoinableChatRow from './JoinableChatRow';

export type CommunityHomeSheet = 'create' | 'people' | 'invite' | 'mute';
export type CommunityHomeSheets = ReturnType<typeof useSheets<CommunityHomeSheet>>;

type CommunityHomeRowProps = { row: HomeRow; state: CommunityHomeState; viewerId: string; openSheet: (sheet: CommunityHomeSheet) => void };

/** One line of a Community's chats, on its own screen and in the Community's Chats tab. */
export function CommunityHomeRow({ row, state, viewerId, openSheet }: CommunityHomeRowProps) {
  const router = useRouter();
  const { home } = state;
  if (row.kind === 'section') return <SectionLabel text={row.title} />;
  if (row.kind === 'mine') return <ChatRow item={row.item} viewerId={viewerId} showCommunity={false} onPress={() => router.push(groupChatRoute(row.item.chat.chatId))} />;
  if (row.kind === 'joinable') {
    return (
      <JoinableChatRow
        chat={row.chat} canManage={home?.canManage === true && home.viewerIsMember} isBusy={state.busyChatId === row.chat.id}
        onJoin={(chat) => void state.join(chat)} onCancelRequest={(chat) => void state.cancelRequest(chat)}
      />
    );
  }
  if (row.kind === 'requests') return <RequestsRow chatId={row.chat.id} name={row.chat.name} count={row.chat.pendingRequests} onAnswered={() => void state.refresh()} />;
  const actions: QuickAction[] = [
    ...(home?.canCreate ? [{ label: 'New group', Icon: MessageSquarePlus, onPress: () => openSheet('create') }] : []),
    ...(home?.canManage ? [{ label: 'Add people', Icon: UserPlus, onPress: () => openSheet('people') }, { label: 'Invite link', Icon: Link2, onPress: () => openSheet('invite') }] : []),
    ...(state.mine.length > 0 ? [state.isEveryChatMuted
      ? { label: 'Unmute all', Icon: Bell, onPress: () => void state.muteAll(0) }
      : { label: 'Mute all', Icon: BellOff, onPress: () => openSheet('mute') }] : []),
  ];
  return <QuickActions actions={actions} />;
}

type RequestsRowProps = { chatId: string; name: string; count: number; onAnswered: () => void };

/** Answered here, because Community staff also answer for chats they are not in. */
function RequestsRow({ chatId, name, count, onAnswered }: RequestsRowProps) {
  const { colors } = useAppTheme();
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${peopleCount(count)} asked to join ${name}`} onPress={() => setIsOpen(true)} android_ripple={{ color: colors.control }} style={styles.requests}>
        <View style={[styles.requestsIcon, { backgroundColor: colors.successSurface }]}><UserPlus size={22} color={colors.successText} /></View>
        <View style={styles.requestsCopy}>
          <Text numberOfLines={1} style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{peopleCount(count)} asked to join</Text>
          <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 14 }}>{name}</Text>
        </View>
        <ChevronRight size={20} color={colors.mutedText} />
      </Pressable>
      <RequestsSheet visible={isOpen} chatId={chatId} chatName={name} onClose={() => { setIsOpen(false); onAnswered(); }} />
    </>
  );
}

/** The sizes of ChatRow, so the text lines up with the chats. */
const styles = StyleSheet.create({
  requests: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  requestsIcon: { width: 52, height: 52, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  requestsCopy: { flex: 1, minWidth: 0, gap: 2 },
});

type CommunityHomeSheetsProps = { state: CommunityHomeState; communityId: string; title: string; viewerId: string; sheets: CommunityHomeSheets };

/** The sheets behind the actions of CommunityHomeRow. */
export function CommunityHomeSheetHost({ state, communityId, title, viewerId, sheets }: CommunityHomeSheetsProps) {
  const { sheet, closeSheet } = sheets;
  const { members } = useGroupChatMembers(sheet === 'people' ? state.announcementsChatId : '');
  const memberIds = useMemo(() => new Set(members.map((member) => member.userId)), [members]);
  return (
    <>
      <CreateGroupChatSheet visible={sheet === 'create'} communityId={communityId} communityTitle={title} announcementsChatId={state.announcementsChatId} viewerId={viewerId} onClose={closeSheet} />
      <PeoplePickerSheet
        visible={sheet === 'people'} title={`Add people to ${title}`} actionLabel="Add" alreadyIn={memberIds} alreadyInNote="Already in the Community"
        viewerId={viewerId} onSubmit={(people) => void state.addPeople(people)} onClose={closeSheet}
      />
      <InviteLinkSheet visible={sheet === 'invite'} communityId={communityId} name={title} onClose={closeSheet} />
      <MuteSheet visible={sheet === 'mute'} title="Mute all groups here" onSelect={(mutedUntil) => void state.muteAll(mutedUntil)} onClose={closeSheet} />
    </>
  );
}
