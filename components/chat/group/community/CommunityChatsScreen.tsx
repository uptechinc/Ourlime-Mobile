import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { FlashList } from '@shopify/flash-list';
import { CircleAlert, EllipsisVertical } from 'lucide-react-native';
import { ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useCommunityHome } from '@/lib/hooks/useCommunityHome';
import { useSheets } from '@/lib/hooks/useSheets';
import { peopleCount } from '@/lib/messaging/groupChatText';
import ScreenHeader from '../info/ScreenHeader';
import ChatListNotice from '../list/ChatListNotice';
import ChatListSkeleton from '../list/ChatListSkeleton';
import GroupChatAvatar from '../list/GroupChatAvatar';
import { CommunityHomeRow, CommunityHomeSheetHost, type CommunityHomeSheet } from './CommunityHomeParts';
import OfflineNote from './OfflineNote';

/** The list opens at the top, also when a chat moves up. */
const START_AT_TOP = { disabled: true } as const;

type CommunityChatsScreenProps = { communityId: string; viewerId: string };

/** A Community as a place to chat: Announcements, the person's groups, and the ones to join. */
export default function CommunityChatsScreen({ communityId, viewerId }: CommunityChatsScreenProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const state = useCommunityHome(communityId);
  const sheets = useSheets<CommunityHomeSheet>();
  const { home, mine } = state;
  const title = home?.title || mine[0]?.chat.communityTitle || '';
  const hasContent = home !== null || mine.length > 0;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.surface }}>
      <ScreenHeader
        title={(
          <Pressable
            accessibilityRole="button" accessibilityLabel={title ? `${title}, open the Community page` : 'Open the Community page'}
            onPress={() => router.push({ pathname: '/communities/[id]', params: { id: communityId } })} style={styles.identity}
          >
            {title ? <GroupChatAvatar name={title} imageUrl={home?.imageUrl || mine[0]?.chat.communityImageUrl || ''} size={40} /> : null}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ color: colors.text, fontSize: 17, fontWeight: '800' }}>{title || 'Community'}</Text>
              {home ? <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 13 }}>{peopleCount(home.memberCount)}</Text> : null}
            </View>
          </Pressable>
        )}
        trailing={home ? <ProjectIconButton accessibilityLabel="More" onPress={() => sheets.openSheet('more')}><EllipsisVertical size={22} color={colors.icon} /></ProjectIconButton> : null}
      />
      {!hasContent ? (
        state.isLoading ? <ChatListSkeleton isSquare /> : (
          <ChatListNotice Icon={CircleAlert} isError title="Groups are unavailable" message={state.errorMessage ?? 'Could not load the groups.'} actionLabel="Try again" onAction={() => void state.refresh()} />
        )
      ) : (
        <FlashList
          data={state.rows}
          extraData={[state.busyChatId, home, colors]}
          keyExtractor={(row) => row.key}
          getItemType={(row) => row.kind}
          maintainVisibleContentPosition={START_AT_TOP}
          renderItem={({ item }) => <CommunityHomeRow row={item} state={state} viewerId={viewerId} openSheet={sheets.openSheet} />}
          ListHeaderComponent={state.errorMessage ? <OfflineNote message={state.errorMessage} onRetry={() => void state.refresh()} /> : null}
          contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}
          refreshControl={<RefreshControl refreshing={state.isRefreshing} onRefresh={() => void state.refresh()} tintColor={colors.accent} colors={[colors.accent]} />}
        />
      )}
      <CommunityHomeSheetHost state={state} communityId={communityId} title={title || 'the Community'} viewerId={viewerId} sheets={sheets} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  identity: { flex: 1, minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 12, paddingRight: 12 },
});
