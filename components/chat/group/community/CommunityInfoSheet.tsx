import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { ChevronRight, ExternalLink, RotateCcw } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useCommunityMembers } from '@/lib/hooks/useCommunityMembers';
import { peopleCount } from '@/lib/messaging/groupChatText';
import type { GroupChatHome } from '@/lib/types/groupChat';
import SectionLabel from '../info/SectionLabel';
import SheetNote from '../info/SheetNote';
import SheetSearch from '../info/SheetSearch';
import GroupChatAvatar from '../list/GroupChatAvatar';

type CommunityInfoSheetProps = { home: GroupChatHome; viewerId: string; onClose: () => void };

const ROLE_LABELS: { [role: string]: string | undefined } = { owner: 'Owner', admin: 'Admin', moderator: 'Moderator' };

/** Who is in a Community, and how big it is. Mount it only while open. */
export default function CommunityInfoSheet({ home, viewerId, onClose }: CommunityInfoSheetProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [text, setText] = useState('');
  const { people, isLoading, hasFailed, isLoadingMore, loadMore, retry } = useCommunityMembers(home.communityId, text);
  const open = (username: string): void => {
    onClose();
    router.push({ pathname: '/profile/[username]', params: { username } });
  };
  return (
    <PickerSheet visible isTall title="Community info" onClose={onClose}>
      <View style={styles.identity}>
        <GroupChatAvatar name={home.title} imageUrl={home.imageUrl} size={52} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={{ color: colors.text, fontSize: 17, fontWeight: '800' }}>{home.title}</Text>
          <Text style={{ color: colors.mutedText, fontSize: 14 }}>{`${peopleCount(home.memberCount)} · ${home.chats.length === 1 ? '1 group' : `${home.chats.length} groups`}`}</Text>
        </View>
      </View>
      <PickerRow
        role="button" label="Open Community page" leading={<ExternalLink size={20} color={colors.icon} />} trailing={<ChevronRight size={20} color={colors.mutedText} />}
        onPress={() => { onClose(); router.push({ pathname: '/communities/[id]', params: { id: home.communityId } }); }}
      />
      <SectionLabel text="People" />
      <SheetSearch value={text} onChange={setText} placeholder="Search people" />
      {hasFailed ? (
        <>
          <SheetNote text="Could not load the people." />
          <PickerRow role="button" label="Try again" leading={<RotateCcw size={20} color={colors.icon} />} onPress={retry} />
        </>
      ) : isLoading ? <ActivityIndicator accessibilityLabel="Loading people" color={colors.accent} style={{ paddingVertical: 24 }} /> : (
        <View style={{ flex: 1 }}>
          <FlashList
            data={people}
            keyExtractor={(person) => person.userId}
            keyboardShouldPersistTaps="handled"
            onEndReached={() => void loadMore()}
            onEndReachedThreshold={0.5}
            renderItem={({ item }) => {
              const name = `${item.firstName} ${item.lastName}`.trim() || item.userName || 'Member';
              const role = ROLE_LABELS[item.role];
              return (
                <PickerRow
                  role="button" label={item.userId === viewerId ? `${name} (you)` : name} detail={item.userName ? `@${item.userName}` : undefined}
                  accessibilityLabel={[name, item.userId === viewerId ? 'you' : '', role ?? ''].filter(Boolean).join(', ')}
                  leading={<UserAvatar userId={item.userId} profileImage={item.profilePicture ?? undefined} firstName={item.firstName || item.userName} size={32} />}
                  trailing={role ? <Text style={{ color: colors.mutedText, fontSize: 13, fontWeight: '600' }}>{role}</Text> : undefined}
                  onPress={() => open(item.userName || item.userId)}
                />
              );
            }}
            ListEmptyComponent={<SheetNote text="Nobody matches." />}
            ListFooterComponent={isLoadingMore ? <ActivityIndicator accessibilityLabel="Loading more people" color={colors.accent} style={{ paddingVertical: 12 }} /> : null}
          />
        </View>
      )}
    </PickerSheet>
  );
}

const styles = StyleSheet.create({ identity: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 } });
