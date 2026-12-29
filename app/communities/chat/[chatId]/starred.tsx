import { useLocalSearchParams } from 'expo-router';
import StarredMessagesScreen from '@/components/chat/group/conversation/StarredMessagesScreen';
import { useAppData } from '@/lib/contexts/AppDataContext';

export default function StarredMessagesRoute() {
  const { chatId = '' } = useLocalSearchParams<{ chatId: string }>();
  const { activeUserId } = useAppData();
  if (!chatId || !activeUserId) return null;
  return <StarredMessagesScreen key={`${activeUserId}:${chatId}`} chatId={chatId} userId={activeUserId} />;
}
