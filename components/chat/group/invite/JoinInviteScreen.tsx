import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { CircleAlert } from 'lucide-react-native';
import { PROJECT_ACTION_GREEN } from '@/components/projectManagement/ProjectUiParts';
import { Skeleton } from '@/components/ui/Skeleton';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useGroupChatRows } from '@/lib/hooks/useGroupChat';
import { useGroupChatInvite } from '@/lib/hooks/useGroupChatInvite';
import { peopleCount } from '@/lib/messaging/groupChatText';
import ScreenHeader from '../info/ScreenHeader';
import ChatListNotice from '../list/ChatListNotice';
import GroupChatAvatar from '../list/GroupChatAvatar';

/** Opened from an invite link: what it leads to, and one button to join. */
export default function JoinInviteScreen({ token }: { token: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();
  const { preview, errorMessage, canRetry, isJoining, reload, join } = useGroupChatInvite(token);
  const { rows } = useGroupChatRows();
  // A chat's link can be opened by someone who is in the Community but not yet in that chat.
  const isInCommunity = rows.some((row) => row.communityId === preview?.communityId);
  const joinsNote = preview?.alreadyMember ? 'You are already in.' : !preview?.chatName ? 'You join its Announcements, General and other groups for everyone.' : isInCommunity || !preview.communityId ? '' : 'You also join the Community and its Announcements.';
  const name = preview?.chatName || preview?.title || '';
  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={{ flex: 1, backgroundColor: colors.surface }}>
      <ScreenHeader title="Invitation" />
      {errorMessage ? (
        <ChatListNotice Icon={CircleAlert} isError title="This invite can't be opened" message={errorMessage} actionLabel={canRetry ? 'Try again' : 'Go to chats'} onAction={() => (canRetry ? void reload() : router.replace('/(tabs)/Chat'))} />
      ) : (
        <View style={[styles.body, { paddingBottom: 8 }]}>
          {preview ? (
            <View style={styles.identity}>
              <GroupChatAvatar name={name} imageUrl={preview.imageUrl} size={96} />
              <Text accessibilityRole="header" style={[styles.name, { color: colors.text }]}>{name}</Text>
              <Text style={[styles.detail, { color: colors.mutedText }]}>
                {preview.chatName ? (preview.communityId ? `A group in ${preview.title}` : `Group · ${peopleCount(preview.memberCount)}`) : `Community · ${peopleCount(preview.memberCount)}`}
              </Text>
              {joinsNote ? <Text style={[styles.detail, { color: colors.secondaryText }]}>{joinsNote}</Text> : null}
            </View>
          ) : (
            <View accessible accessibilityLabel="Loading the invitation" style={styles.identity}>
              <Skeleton width={96} height={96} borderRadius={27} />
              <Skeleton width={180} height={22} borderRadius={6} />
              <Skeleton width={130} height={14} borderRadius={4} />
            </View>
          )}
          {preview ? (
            <Pressable accessibilityRole="button" accessibilityState={{ busy: isJoining }} disabled={isJoining} onPress={() => void join()} style={[styles.button, { backgroundColor: PROJECT_ACTION_GREEN }]}>
              {isJoining ? <ActivityIndicator color="#ffffff" /> : <Text style={{ color: '#ffffff', fontSize: 16, fontWeight: '700' }}>{preview.alreadyMember ? 'Open' : 'Join'}</Text>}
            </Pressable>
          ) : null}
        </View>
      )}
      <View style={{ paddingBottom: insets.bottom }}><CopyrightFooter /></View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1, paddingHorizontal: 24 },
  identity: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 },
  name: { fontSize: 24, fontWeight: '800', textAlign: 'center' },
  detail: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  button: { minHeight: 52, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
