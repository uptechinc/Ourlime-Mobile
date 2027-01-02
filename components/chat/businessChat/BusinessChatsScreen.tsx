import { StatusBar, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FlashList } from '@shopify/flash-list';
import { useRouter } from 'expo-router';
import { CircleAlert, Store } from 'lucide-react-native';
import OfflineNote from '@/components/chat/group/community/OfflineNote';
import ChatListNotice from '@/components/chat/group/list/ChatListNotice';
import ChatListSkeleton from '@/components/chat/group/list/ChatListSkeleton';
import { useAppData } from '@/lib/contexts/AppDataContext';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useBusinessChats } from '@/lib/hooks/useBusinessChats';
import { businessChatId, type BusinessChat } from '@/lib/messaging/businessChats';
import { businessChatRoute } from '@/lib/navigation/businessChatRoutes';
import BusinessChatHeader from './BusinessChatHeader';
import BusinessChatRow from './BusinessChatRow';

/** Questions about market listings, from buyers and to sellers (the website's Business chats). */
export default function BusinessChatsScreen() {
  const { isDark, colors } = useAppTheme();
  const router = useRouter();
  const userId = useAppData().activeUserId ?? '';
  const { chats, isLoading, hasError, reload } = useBusinessChats(userId);

  /** The oldest chats were saved under another id; their screen needs it to find them. */
  const handleOpen = (chat: BusinessChat): void => router.push(businessChatRoute(chat.peerId, chat.chatId === businessChatId(userId, chat.peerId) ? '' : chat.chatId));

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.surface }}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.surface} />
      <BusinessChatHeader>
        <Text accessibilityRole="header" style={{ flex: 1, color: colors.text, fontSize: 18, fontWeight: '800' }}>Business chats</Text>
      </BusinessChatHeader>
      <FlashList
        data={chats}
        keyExtractor={(chat) => chat.chatId}
        renderItem={({ item }) => <BusinessChatRow key={item.chatId} chat={item} onPress={handleOpen} />}
        ListHeaderComponent={hasError && chats.length > 0 ? <OfflineNote message="Showing saved chats." onRetry={reload} /> : null}
        ListEmptyComponent={isLoading ? <ChatListSkeleton /> : hasError ? (
          <ChatListNotice Icon={CircleAlert} isError title="Business chats are unavailable" message="Check your connection and try again." actionLabel="Try again" onAction={reload} />
        ) : (
          <ChatListNotice Icon={Store} title="No business chats yet" message="Questions about products in the market show here." />
        )}
      />
    </SafeAreaView>
  );
}
