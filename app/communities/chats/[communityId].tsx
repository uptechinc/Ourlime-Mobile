import { useLocalSearchParams } from 'expo-router';
import CommunityChatsScreen from '@/components/chat/group/community/CommunityChatsScreen';
import { useAppData } from '@/lib/contexts/AppDataContext';

export default function CommunityChatsRoute() {
  const { communityId = '' } = useLocalSearchParams<{ communityId: string }>();
  const { activeUserId } = useAppData();
  if (!communityId || !activeUserId) return null;
  return <CommunityChatsScreen key={`${activeUserId}:${communityId}`} communityId={communityId} viewerId={activeUserId} />;
}
