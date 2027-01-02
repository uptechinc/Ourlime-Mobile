import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, Store } from 'lucide-react-native';
import UnreadMark from '@/components/chat/group/list/UnreadMark';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useBusinessChats } from '@/lib/hooks/useBusinessChats';
import { BUSINESS_CHATS_ROUTE } from '@/lib/navigation/businessChatRoutes';

/** Above the chat list: the way to the chats with buyers and sellers. Only for members who have any. */
export default function BusinessChatsEntry({ userId }: { userId: string }) {
  const { colors } = useAppTheme();
  const router = useRouter();
  const { chats, unreadChats } = useBusinessChats(userId);
  if (chats.length === 0) return null;
  const preview = chats[0].product ? `About ${chats[0].product.productTitle}` : 'Chats with buyers and sellers';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Business chats${unreadChats > 0 ? `, ${unreadChats} unread` : ''}`}
      android_ripple={{ color: colors.control }}
      onPress={() => router.push(BUSINESS_CHATS_ROUTE)}
      style={[styles.row, { borderBottomColor: colors.border }]}
    >
      <View style={[styles.icon, { backgroundColor: colors.successSurface }]}><Store size={22} color={colors.accentText} /></View>
      <View style={styles.copy}>
        <Text style={[styles.title, { color: colors.text, fontWeight: unreadChats > 0 ? '800' : '600' }]}>Business chats</Text>
        <Text numberOfLines={1} style={[styles.preview, { color: colors.mutedText }]}>{preview}</Text>
      </View>
      <UnreadMark count={unreadChats} />
      <ChevronRight size={18} color={colors.mutedText} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 16 },
  preview: { fontSize: 14 },
});
