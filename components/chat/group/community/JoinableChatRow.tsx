import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { EyeOff } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { peopleCount } from '@/lib/messaging/groupChatText';
import type { GroupChatListItem } from '@/lib/types/groupChat';
import GroupChatAvatar from '../list/GroupChatAvatar';

type JoinableChatRowProps = {
  chat: GroupChatListItem;
  /** Community staff join at once, also where others have to ask. */
  canManage: boolean;
  isBusy: boolean;
  onJoin: (chat: GroupChatListItem) => void;
  onCancelRequest: (chat: GroupChatListItem) => void;
};

export default function JoinableChatRow({ chat, canManage, isBusy, onJoin, onCancelRequest }: JoinableChatRowProps) {
  const { colors } = useAppTheme();
  const isAsking = chat.visibility === 'request' && !canManage;
  const actionLabel = chat.hasRequested ? 'Cancel request' : isAsking ? 'Ask to join' : 'Join';
  return (
    <View style={styles.row}>
      <GroupChatAvatar name={chat.name} imageUrl={chat.imageUrl} communityImageUrl={chat.communityImageUrl} kind={chat.kind} />
      <View style={styles.copy}>
        <View style={styles.nameLine}>
          <Text numberOfLines={1} style={{ flexShrink: 1, color: colors.text, fontSize: 16, fontWeight: '600' }}>{chat.name}</Text>
          {chat.visibility === 'hidden' ? <EyeOff size={16} color={colors.mutedText} accessibilityLabel="Hidden group" /> : null}
        </View>
        <Text numberOfLines={2} style={{ color: colors.mutedText, fontSize: 14 }}>{chat.description || peopleCount(chat.memberCount)}</Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${actionLabel}, ${chat.name}`}
        accessibilityState={{ busy: isBusy }}
        disabled={isBusy}
        onPress={() => (chat.hasRequested ? onCancelRequest(chat) : onJoin(chat))}
        style={[styles.button, { backgroundColor: chat.hasRequested ? colors.control : colors.successSurface }]}
      >
        {isBusy ? <ActivityIndicator size="small" color={colors.accent} /> : <Text style={{ color: chat.hasRequested ? colors.secondaryText : colors.successText, fontSize: 14, fontWeight: '700' }}>{actionLabel}</Text>}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  button: { minHeight: 44, minWidth: 64, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12 },
});
