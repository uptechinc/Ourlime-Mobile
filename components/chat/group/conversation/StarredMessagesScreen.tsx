import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import ConversationSearch from '@/components/chat/group/conversation/ConversationSearch';
import { useConversationPeople } from '@/components/chat/group/conversation/useConversationPeople';
import { useStarredMessages } from '@/components/chat/group/conversation/useStarredMessages';
import ScreenHeader from '@/components/chat/group/info/ScreenHeader';
import ChatListSkeleton from '@/components/chat/group/list/ChatListSkeleton';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useGroupChatMembers } from '@/lib/hooks/useGroupChat';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';
import { groupChatMessageRoute } from '@/lib/navigation/groupChatRoutes';

const NONE: readonly GroupTimelineMessage[] = [];

type StarredMessagesScreenProps = { chatId: string; userId: string };

/** The messages this person starred in one chat. A tap goes back to the conversation, at that message. */
export default function StarredMessagesScreen({ chatId, userId }: StarredMessagesScreenProps) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const { starredIds, isLoading } = useStarredMessages(userId, chatId);
  const { members } = useGroupChatMembers(chatId);
  const people = useConversationPeople(members);
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={[styles.fill, { backgroundColor: colors.surface }]}>
      <ScreenHeader title="Starred messages" />
      <View style={styles.fill}>
        {isLoading ? <ChatListSkeleton /> : (
          <ConversationSearch
            chatId={chatId} userId={userId} text="" loadedMessages={NONE} starredIds={starredIds} people={people} isTitleHidden
            onOpen={(messageId) => router.dismissTo(groupChatMessageRoute(chatId, messageId))}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
