import { useLocalSearchParams } from 'expo-router';
import GroupConversationScreen from '@/components/chat/group/conversation/GroupConversationScreen';
import { useAppData } from '@/lib/contexts/AppDataContext';

export default function GroupChatRoute() {
  const { chatId = '', message = '', call = '', at = '' } = useLocalSearchParams<{ chatId: string; message?: string; call?: string; at?: string }>();
  const { activeUserId } = useAppData();
  if (!chatId || !activeUserId) return null;
  return <GroupConversationScreen key={`${activeUserId}:${chatId}`} chatId={chatId} userId={activeUserId} openMessageId={message} openCallId={call} openedAt={at} />;
}
