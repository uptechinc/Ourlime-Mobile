import { Pressable, StyleSheet, Text, View } from 'react-native';
import UnreadMark from '@/components/chat/group/list/UnreadMark';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useBusinessPeer } from '@/lib/hooks/useBusinessPeer';
import { businessPeerName, type BusinessChat } from '@/lib/messaging/businessChats';
import { chatListTime } from '@/lib/messaging/chatList';

type BusinessChatRowProps = { chat: BusinessChat; onPress: (chat: BusinessChat) => void };

/** One chat with a buyer or a seller, and the listing it is about. */
export default function BusinessChatRow({ chat, onPress }: BusinessChatRowProps) {
  const { colors } = useAppTheme();
  const name = businessPeerName(useBusinessPeer(chat.peerId, chat.peer));
  const isUnread = chat.unreadCount > 0;
  const subject = chat.product ? `About ${chat.product.productTitle}` : '';
  const time = chatListTime(chat.lastMessageAt);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[name, isUnread ? `${chat.unreadCount} unread` : '', subject, time].filter(Boolean).join(', ')}
      android_ripple={{ color: colors.control }}
      onPress={() => onPress(chat)}
      style={styles.row}
    >
      <UserAvatar userId={chat.peerId} firstName={name} size={52} />
      <View style={styles.copy}>
        <View style={styles.line}>
          <Text numberOfLines={1} style={[styles.name, { color: colors.text, fontWeight: isUnread ? '800' : '600' }]}>{name}</Text>
          <Text style={[styles.time, { color: isUnread ? colors.accentText : colors.mutedText }]}>{time}</Text>
        </View>
        <View style={styles.line}>
          <Text numberOfLines={1} style={[styles.subject, { color: isUnread ? colors.secondaryText : colors.mutedText }]}>{subject}</Text>
          <UnreadMark count={chat.unreadCount} />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  line: { minHeight: 20, flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flex: 1, fontSize: 16 },
  time: { fontSize: 12 },
  subject: { flex: 1, fontSize: 14 },
});
