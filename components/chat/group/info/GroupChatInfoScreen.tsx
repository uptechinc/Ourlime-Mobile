import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { CircleAlert, Ellipsis } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { ChatMediaPanel } from '@/components/chat/ChatMediaPanel';
import ChatPhotoViewer from '@/components/chat/ChatPhotoViewer';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useGroupChatInfo } from '@/lib/hooks/useGroupChatInfo';
import { useGroupChatMedia } from '@/lib/hooks/useGroupChatMedia';
import { useGroupChatRequests } from '@/lib/hooks/useGroupChatRequests';
import { useSheets } from '@/lib/hooks/useSheets';
import type { ChatPhoto } from '@/lib/messaging/chatPhoto';
import { memberRoleLabel } from '@/lib/messaging/groupMembers';
import { groupChatMessageRoute } from '@/lib/navigation/groupChatRoutes';
import { canHaveJoinRequests, type GroupChatMember } from '@/lib/types/groupChat';
import ChatListNotice from '../list/ChatListNotice';
import InfoHeader, { type InfoSheet } from './InfoHeader';
import InfoSheets from './InfoSheets';
import InfoSkeleton from './InfoSkeleton';
import MemberActionsSheet from './MemberActionsSheet';
import ScreenHeader from './ScreenHeader';
import SheetNote from './SheetNote';
import { afterModalClose } from '@/lib/utils/afterModalClose';

type GroupChatInfoScreenProps = { chatId: string; viewerId: string };

/** One community chat: what it is, who is in it, and what this person may change. */
export default function GroupChatInfoScreen({ chatId, viewerId }: GroupChatInfoScreenProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const info = useGroupChatInfo(chatId, viewerId);
  const { chat, members, status } = info;
  const sheets = useSheets<InfoSheet>();
  const media = useGroupChatMedia(chatId, viewerId, info.row?.clearedAt ?? 0);
  const requests = useGroupChatRequests(info.isAdmin && chat && canHaveJoinRequests(chat) ? chatId : '');
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<GroupChatMember | null>(null);
  const [isMediaOpen, setIsMediaOpen] = useState(false);
  const [photo, setPhoto] = useState<ChatPhoto | null>(null);

  const query = search.trim().toLocaleLowerCase();
  const shown = useMemo(() => (query ? members.filter((member) => `${member.name} ${member.userName} ${member.tag ?? ''}`.toLocaleLowerCase().includes(query)) : members), [members, query]);

  const openMedia = async (): Promise<void> => {
    const problem = await media.load();
    if (problem) toast.error(problem);
    setIsMediaOpen(true);
  };
  const isReady = chat !== null && status === 'ready';

  const renderMember = ({ item }: { item: GroupChatMember }) => {
    const isViewer = item.userId === viewerId;
    const roleLabel = memberRoleLabel(item.userId, item.role, info.home);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${isViewer ? 'You' : item.name}${item.tag ? `, ${item.tag}` : ''}${roleLabel ? `, ${roleLabel === 'Admin' ? 'group admin' : roleLabel}` : ''}`}
        accessibilityHint={isViewer ? 'Changes your tag' : undefined}
        onPress={() => (isViewer ? sheets.openSheet('tag') : setChosen(item))}
        android_ripple={{ color: colors.control }}
        style={styles.member}
      >
        <UserAvatar userId={item.userId} profileImage={item.profileImage} firstName={item.name} size={40} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: colors.text, fontSize: 16, fontWeight: '600' }}>{isViewer ? 'You' : item.name}</Text>
          {item.tag ? <Text numberOfLines={1} style={{ color: colors.secondaryText, fontSize: 13 }}>{item.tag}</Text> : isViewer ? <Text style={{ color: colors.accentText, fontSize: 13, fontWeight: '600' }}>Add your tag</Text>
            : item.userName ? <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 13 }}>@{item.userName}</Text> : null}
        </View>
        {roleLabel ? <Text style={{ color: colors.accentText, fontSize: 13, fontWeight: '700' }}>{roleLabel}</Text> : null}
      </Pressable>
    );
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.surface }}>
      <ScreenHeader
        title="Group info"
        trailing={isReady ? (
          <>
            {info.canEditInfo ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Edit group" onPress={() => sheets.openSheet('edit')} style={styles.headerButton}><Text style={{ color: colors.accentText, fontSize: 16, fontWeight: '700' }}>Edit</Text></Pressable>
            ) : null}
            <Pressable accessibilityRole="button" accessibilityLabel="More actions" onPress={() => sheets.openSheet('more')} style={styles.headerButton}><Ellipsis size={24} color={colors.icon} /></Pressable>
          </>
        ) : null}
      />
      {!isReady ? (
        status === 'loading' || status === 'ready' ? <InfoSkeleton /> : status === 'missing'
          ? <ChatListNotice Icon={CircleAlert} title="You are not in this group" message="It was deleted, or you left it." />
          : <ChatListNotice Icon={CircleAlert} isError title="Group info is unavailable" message={info.errorMessage ?? 'Could not load this group.'} />
      ) : (
        <>
          <FlashList
            data={shown}
            extraData={[viewerId, colors, info.home]}
            keyExtractor={(member) => member.userId}
            renderItem={renderMember}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
            ListHeaderComponent={(
              <InfoHeader info={info} chat={chat} viewerId={viewerId} requestCount={requests.requests.length} isLoadingMedia={media.isLoading} search={search} onChangeSearch={setSearch} openSheet={sheets.openSheet} onOpenMedia={() => void openMedia()} />
            )}
            ListFooterComponent={CopyrightFooter}
            ListEmptyComponent={info.membersError ? null : <SheetNote text={info.isLoadingMembers ? 'Loading people…' : 'Nobody matches.'} />}
          />
          <InfoSheets info={info} chat={chat} viewerId={viewerId} sheets={sheets} onRequestsClosed={() => void requests.reload()} />
          <MemberActionsSheet
            member={chosen} viewerId={viewerId} home={info.home} viewerIsAdmin={info.isAdmin} canRemove={chat.kind !== 'announcements'} isStandalone={!chat.communityId}
            onShareHistory={!chat.newMembersSeeHistory && chat.kind !== 'announcements' && info.canAddPeople ? (member, count) => void info.shareHistory(member, count) : undefined}
            onSetRole={(member, role) => void info.setRole(member, role)} onRemove={(member) => void info.remove(member)} onRemoveCommunityAdmin={(member) => void info.removeCommunityAdmin(member)} onClose={() => setChosen(null)}
          />
          <ChatMediaPanel visible={isMediaOpen} onClose={() => setIsMediaOpen(false)} messages={media.messages} friendName={chat.name} onImagePress={(next) => { setIsMediaOpen(false); afterModalClose(() => setPhoto(next)); }}
            onJumpToMessage={(messageId) => { setIsMediaOpen(false); router.dismissTo(groupChatMessageRoute(chatId, messageId)); }} />
          {photo ? <ChatPhotoViewer photo={photo} onClose={() => setPhoto(null)} /> : null}
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  headerButton: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  member: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
});
