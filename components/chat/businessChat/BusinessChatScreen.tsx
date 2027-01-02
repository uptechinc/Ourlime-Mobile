import { useLocalSearchParams } from 'expo-router';
import { useAppData } from '@/lib/contexts/AppDataContext';
import { businessChatId } from '@/lib/messaging/businessChats';
import BusinessConversationView from './BusinessConversationView';

/** /chat/business/{peerId}: the chat with one buyer or seller. */
export default function BusinessChatScreen() {
  const { peerId = '', chatId = '' } = useLocalSearchParams<{ peerId: string; chatId?: string }>();
  const userId = useAppData().activeUserId ?? '';
  // A new screen for every chat, so nothing typed or sent for one person shows up with the next.
  return <BusinessConversationView key={`${userId}:${peerId}`} userId={userId} peerId={peerId} savedChatId={chatId || businessChatId(userId, peerId)} />;
}
