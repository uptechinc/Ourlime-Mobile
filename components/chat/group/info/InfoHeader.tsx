import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { format } from 'date-fns';
import { Bell, BellOff, ChevronRight, History, Image as ImageIcon, Link2, Pin, PinOff, Star, UserMinus, UserPlus, UsersRound } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import ProfileImageViewer from '@/components/profile/ProfileImageViewer';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GroupChatInfoState } from '@/lib/hooks/useGroupChatInfo';
import { peopleCount } from '@/lib/messaging/groupChatText';
import { communityChatsRoute, groupChatStarredRoute } from '@/lib/navigation/groupChatRoutes';
import type { GroupChat } from '@/lib/types/groupChat';
import GroupChatAvatar from '../list/GroupChatAvatar';
import ChatSettingRows from './ChatSettingRows';
import QuickActions, { type QuickAction } from './QuickActions';
import SectionLabel from './SectionLabel';
import SheetSearch from './SheetSearch';

/** From this many people on, the list can be searched. */
const SEARCH_FROM = 12;

export type InfoSheet = 'notify' | 'changes' | 'tag' | 'report' | 'link' | 'unlink' | 'similar' | 'similarWait' | 'edit' | 'people' | 'removePeople' | 'invite' | 'mute' | 'requests' | 'more' | 'import' | 'clear' | 'leave' | 'delete';

type InfoHeaderProps = {
  info: GroupChatInfoState;
  chat: GroupChat;
  viewerId: string;
  requestCount: number;
  isLoadingMedia: boolean;
  search: string;
  onChangeSearch: (search: string) => void;
  openSheet: (sheet: InfoSheet) => void;
  onOpenMedia: () => void;
};

/** Everything above the people in chat info. */
export default function InfoHeader({ info, chat, viewerId, requestCount, isLoadingMedia, search, onChangeSearch, openSheet, onOpenMedia }: InfoHeaderProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [isPhotoOpen, setIsPhotoOpen] = useState(false);
  const arrow = <ChevronRight size={20} color={colors.mutedText} />;
  const letsPeopleIn = chat.kind !== 'announcements';
  const creator = chat.createdBy === viewerId ? 'you' : info.nameOf(chat.createdBy);
  const actions: QuickAction[] = [
    { label: info.isPinned ? 'Unpin' : 'Pin', Icon: info.isPinned ? PinOff : Pin, onPress: () => void info.setPinned(!info.isPinned) },
    info.isMuted ? { label: 'Unmute', Icon: Bell, onPress: () => void info.mute(0) } : { label: 'Mute', Icon: BellOff, onPress: () => openSheet('mute') },
    ...(letsPeopleIn && info.canAddPeople ? [{ label: 'Add people', Icon: UserPlus, onPress: () => openSheet('people') }] : []),
    ...(letsPeopleIn && info.canInvite ? [{ label: 'Invite link', Icon: Link2, onPress: () => openSheet('invite') }] : []),
  ];
  return (
    <View>
      <View style={styles.identity}>
        <Pressable accessibilityRole="imagebutton" accessibilityLabel={`Photo of ${chat.name}`} disabled={!chat.imageUrl} onPress={() => setIsPhotoOpen(true)}>
          <GroupChatAvatar name={chat.name} imageUrl={chat.imageUrl} communityImageUrl={chat.communityImageUrl} kind={chat.kind} size={96} />
        </Pressable>
        <Text accessibilityRole="header" style={[styles.name, { color: colors.text }]}>{chat.name}</Text>
        <Text style={{ color: colors.mutedText, fontSize: 14 }}>{peopleCount(chat.memberCount)}</Text>
        {chat.description ? <Text selectable style={[styles.description, { color: colors.secondaryText }]}>{chat.description}</Text> : null}
        {chat.createdAt > 0 ? <Text style={{ marginTop: 8, color: colors.mutedText, fontSize: 13, textAlign: 'center' }}>{`Created ${creator ? `by ${creator}, ` : ''}${format(chat.createdAt, 'd MMM yyyy')}`}</Text> : null}
      </View>
      <QuickActions actions={actions} />
      <PickerRow role="button" label="Notifications" detail={info.isMuted ? 'Muted' : info.notifyFor === 'mentions' ? 'Mentions only' : 'All messages'} leading={<Bell size={20} color={colors.icon} />} trailing={arrow} onPress={() => openSheet('notify')} />
      {chat.communityId ? <PickerRow role="button" label={chat.communityTitle || 'Community'} detail="All groups of this Community" leading={<UsersRound size={20} color={colors.icon} />} trailing={arrow} onPress={() => router.push(communityChatsRoute(chat.communityId))} /> : null}
      <PickerRow role="button" label="Media, links and files" leading={<ImageIcon size={20} color={colors.icon} />} trailing={isLoadingMedia ? <ActivityIndicator color={colors.accent} /> : arrow} isDisabled={isLoadingMedia} onPress={onOpenMedia} />
      <PickerRow role="button" label="Starred messages" leading={<Star size={20} color={colors.icon} />} trailing={arrow} onPress={() => router.push(groupChatStarredRoute(chat.id))} />
      {requestCount > 0 ? <PickerRow role="button" label="Requests to join" detail={`${peopleCount(requestCount)} waiting`} leading={<UserPlus size={20} color={colors.accentText} />} trailing={arrow} onPress={() => openSheet('requests')} /> : null}
      {info.isAdmin ? <ChatSettingRows info={info} chat={chat} viewerId={viewerId} /> : null}
      {chat.kind !== 'announcements' ? <PickerRow role="button" label="Member changes" detail="Who joined and left" leading={<History size={20} color={colors.icon} />} trailing={arrow} onPress={() => openSheet('changes')} /> : null}
      {info.isAdmin && letsPeopleIn && info.removable.length > 0 ? <PickerRow role="button" label="Remove people" detail="Choose several at once" leading={<UserMinus size={20} color={colors.icon} />} trailing={arrow} onPress={() => openSheet('removePeople')} /> : null}
      <SectionLabel text={info.canSeeMembers ? 'People' : 'Admins'} />
      {info.canSeeMembers ? null : <Text style={{ paddingHorizontal: 16, paddingVertical: 4, color: colors.mutedText, fontSize: 14 }}>Only admins see everyone in this group.</Text>}
      {info.members.length >= SEARCH_FROM ? <SheetSearch value={search} onChange={onChangeSearch} placeholder="Search people" /> : null}
      {info.membersError ? <Text accessibilityRole="alert" style={{ paddingHorizontal: 16, paddingVertical: 8, color: colors.destructiveText, fontSize: 14 }}>{info.membersError}</Text> : null}
      <ProfileImageViewer visible={isPhotoOpen} imageUrl={chat.imageUrl} label={chat.name} onClose={() => setIsPhotoOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  identity: { alignItems: 'center', gap: 4, paddingHorizontal: 24, paddingTop: 24, paddingBottom: 8 },
  name: { marginTop: 8, fontSize: 22, fontWeight: '800', textAlign: 'center' },
  description: { marginTop: 8, fontSize: 15, lineHeight: 21, textAlign: 'center' },
});
