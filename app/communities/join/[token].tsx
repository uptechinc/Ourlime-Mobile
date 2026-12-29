import { useLocalSearchParams } from 'expo-router';
import JoinInviteScreen from '@/components/chat/group/invite/JoinInviteScreen';

export default function JoinCommunityRoute() {
  const { token = '' } = useLocalSearchParams<{ token: string }>();
  return <JoinInviteScreen key={token} token={token} />;
}
