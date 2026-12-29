import { useLocalSearchParams } from 'expo-router';
import GroupChatInfoScreen from '@/components/chat/group/info/GroupChatInfoScreen';
import { useAppData } from '@/lib/contexts/AppDataContext';

export default function GroupChatInfoRoute() {
  const { chatId = '' } = useLocalSearchParams<{ chatId: string }>();
  const { activeUserId } = useAppData();
  if (!chatId || !activeUserId) return null;
  return <GroupChatInfoScreen key={`${activeUserId}:${chatId}`} chatId={chatId} viewerId={activeUserId} />;
}
