import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Pressable, RefreshControl, StatusBar, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FlashList } from '@shopify/flash-list';
import { useFocusEffect, useRouter } from 'expo-router';
import { Archive, CircleAlert, MessageCircle, Search, UsersRound } from 'lucide-react-native';
import OfflineNote from '@/components/chat/group/community/OfflineNote';
import ChatFilterChips from '@/components/chat/group/list/ChatFilterChips';
import { ChatListHeader, ChatSelectionHeader } from '@/components/chat/group/list/ChatListHeader';
import ChatListNotice from '@/components/chat/group/list/ChatListNotice';
import ChatListSkeleton from '@/components/chat/group/list/ChatListSkeleton';
import ChatRow from '@/components/chat/group/list/ChatRow';
import ChatSelectionBar from '@/components/chat/group/list/ChatSelectionBar';
import ChatSelectionSheets, { type SelectionSheet } from '@/components/chat/group/list/ChatSelectionSheets';
import CommunityHeadingRow from '@/components/chat/group/list/CommunityHeadingRow';
import NewChatSheets, { type NewSheet } from '@/components/chat/group/list/NewChatSheets';
import SwipeableChatRow from '@/components/chat/group/list/SwipeableChatRow';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useChatList } from '@/lib/hooks/useChatList';
import { useChatSelection } from '@/lib/hooks/useChatSelection';
import { useSheets } from '@/lib/hooks/useSheets';
import type { ChatListFilter, ChatListItem, ChatListRow } from '@/lib/messaging/chatList';
import type { ConversationEntry } from '@/lib/messaging/MessagingService';
import { communityChatsRoute, groupChatRoute } from '@/lib/navigation/groupChatRoutes';
import { AuthService } from '@/lib/services/AuthService';
import { conversationResourceService } from '@/lib/services/ConversationResourceService';
import { simpleChatMessageService } from '@/lib/services/SimpleChatMessageService';

const authService = AuthService.getInstance();
/** The list opens at the top: otherwise it stays with the old first chat when a newer one arrives above it. */
const START_AT_TOP = { disabled: true } as const;

/** 1:1 and community chats in one list. */
export default function ChatTabScreen() {
  const router = useRouter();
  const { isDark, colors } = useAppTheme();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<ChatListFilter>('all');
  const currentUserId = authService.getCurrentUser()?.uid ?? '';
  const list = useChatList(currentUserId, filter, search);
  const selection = useChatSelection(currentUserId, list.items);
  const { sheet, openSheet, closeSheet } = useSheets<NewSheet | SelectionSheet>();
  const { isSelecting, toggle, stop } = selection;
  const isSearching = search.trim() !== '';

  // Push notifications of archived 1:1 chats are held back with this copy on the phone.
  const { people } = list;
  const archivedIds = people.filter((person) => person.isArchived).map((person) => person.uid).join(',');
  const hasPeople = people.length > 0;
  useEffect(() => {
    if (!currentUserId || !hasPeople) return;
    void AsyncStorage.setItem(`ourlime_archived_chats_${currentUserId}`, JSON.stringify(archivedIds ? archivedIds.split(',') : [])).catch(() => undefined);
  }, [archivedIds, currentUserId, hasPeople]);

  // The phone's Back button stops choosing before it leaves the tab.
  useFocusEffect(useCallback(() => {
    if (!isSelecting) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      stop();
      return true;
    });
    return () => subscription.remove();
  }, [isSelecting, stop]));

  const openPerson = useCallback((person: ConversationEntry): void => {
    if (currentUserId) {
      void conversationResourceService.patchConversation(currentUserId, person.uid, { unreadCount: 0 });
      void simpleChatMessageService.markRead(person.uid);
    }
    router.push({ pathname: '/chat/[id]', params: { id: person.uid } });
  }, [currentUserId, router]);

  const handlePress = useCallback((item: ChatListItem): void => {
    if (isSelecting) toggle(item);
    else if (item.kind === 'person') openPerson(item.person);
    else router.push(groupChatRoute(item.chat.chatId));
  }, [isSelecting, openPerson, router, toggle]);

  const hasManyCommunities = new Set(list.items.flatMap((item) => (item.kind === 'community' ? [item.chat.communityId] : []))).size > 1;
  const visibleChats = list.rows.filter((row): row is ChatListItem => row.kind !== 'heading');
  const renderRow = ({ item }: { item: ChatListRow }) => (item.kind === 'heading' ? (
    <CommunityHeadingRow title={item.title} imageUrl={item.imageUrl} onPress={() => router.push(communityChatsRoute(item.communityId))} />
  ) : (
    // The key keeps a half-finished swipe with its own chat when the list reuses rows.
    <SwipeableChatRow key={item.key} item={item} isEnabled={!isSelecting} onToggleRead={selection.swipe.toggleRead} onToggleArchive={selection.swipe.toggleArchive}>
      <ChatRow
        item={item}
        viewerId={currentUserId}
        activity={item.kind === 'person' ? list.activityOf(item.person) : 'offline'}
        showCommunity={hasManyCommunities && (filter !== 'communities' || isSearching)}
        isSelecting={isSelecting}
        isSelected={selection.selectedKeys.has(item.key)}
        onPress={handlePress}
        onLongPress={toggle}
      />
    </SwipeableChatRow>
  ));

  // Community chats that could not load are mentioned only where they are looked for; 1:1 chats stay as they are.
  const listError = filter === 'communities' ? list.communityError : list.peopleError;
  const renderEmpty = () => {
    if (list.isLoading) return <ChatListSkeleton isSquare={filter === 'communities'} />;
    if (listError) return <ChatListNotice Icon={CircleAlert} isError title="Chats are unavailable" message={listError} actionLabel="Try again" onAction={list.refresh} />;
    if (isSearching) return <ChatListNotice Icon={Search} title="No chats found" message={`Nothing matches "${search.trim()}".`} />;
    if (filter === 'unread') return <ChatListNotice Icon={MessageCircle} title="You're all caught up" message="Chats with new messages appear here." />;
    if (filter === 'archived') return <ChatListNotice Icon={Archive} title="No archived chats" message="Swipe a chat to the left to archive it." />;
    if (filter === 'communities') return <ChatListNotice Icon={UsersRound} title="No community chats yet" message="Create a Community for your company, club or family, or join one with an invite link." actionLabel="New community" onAction={() => openSheet('community')} />;
    return <ChatListNotice Icon={MessageCircle} title="No chats yet" message="Message a friend, or create a Community to chat with a group." actionLabel="New chat" onAction={() => openSheet('person')} />;
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.surface }}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.surface} />
      {isSelecting ? (
        <ChatSelectionHeader
          count={selection.selected.length}
          isEverythingSelected={visibleChats.length > 0 && visibleChats.every((item) => selection.selectedKeys.has(item.key))}
          onToggleAll={() => selection.toggleAll(visibleChats)}
          onClose={stop}
        />
      ) : (
        <>
          <ChatListHeader search={search} onChangeSearch={setSearch} onNewPress={() => openSheet('new')} />
          {/* A search looks through every chat, so the chips would only mislead. */}
          {isSearching ? null : <ChatFilterChips value={filter} counts={{ unread: list.unreadChats, archived: list.archivedChats }} onChange={setFilter} />}
        </>
      )}

      <FlashList
        key={isSearching ? 'search' : filter}
        data={list.rows}
        extraData={[selection.selectedKeys, list.activityOf, hasManyCommunities, colors]}
        keyExtractor={(row) => row.key}
        getItemType={(row) => row.kind}
        maintainVisibleContentPosition={START_AT_TOP}
        renderItem={renderRow}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={{ paddingBottom: 24 }}
        ListHeaderComponent={listError && list.rows.length > 0 ? <OfflineNote message="Showing saved chats." onRetry={list.refresh} /> : null}
        ListEmptyComponent={renderEmpty()}
        ListFooterComponent={list.hasMore && filter !== 'communities' && !isSearching && list.rows.length > 0 ? (
          <Pressable accessibilityRole="button" onPress={() => void list.loadMore()} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: colors.accentText, fontSize: 14, fontWeight: '700' }}>Load older chats</Text>
          </Pressable>
        ) : null}
        refreshControl={<RefreshControl refreshing={list.isRefreshing} onRefresh={list.refresh} tintColor={colors.accent} colors={[colors.accent]} />}
      />

      {isSelecting ? (
        <ChatSelectionBar
          selection={selection.summary}
          onPin={selection.togglePin}
          onArchive={selection.toggleArchive}
          onRead={selection.toggleRead}
          onMute={() => (selection.summary.allMuted ? selection.mute(0) : openSheet('mute'))}
          onDelete={() => openSheet('clear')}
          onMore={() => openSheet('more')}
        />
      ) : null}
      <ChatSelectionSheets sheet={sheet} selection={selection.summary} onOpen={openSheet} onMute={selection.mute} onClear={selection.clear} onLeave={selection.leave} onClose={closeSheet} />
      <NewChatSheets
        sheet={sheet} viewerId={currentUserId} people={people} onOpen={openSheet} onClose={closeSheet}
        onSelectPerson={(person) => { closeSheet(); openPerson(person); }}
      />
    </SafeAreaView>
  );
}
