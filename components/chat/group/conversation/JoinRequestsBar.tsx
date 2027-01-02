import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { ChevronRight, UserPlus } from 'lucide-react-native';
import RequestsSheet from '@/components/chat/group/info/RequestsSheet';
import { PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useGroupChatRequests } from '@/lib/hooks/useGroupChatRequests';

/** For admins of a group people must ask to join: who is waiting, one tap away from the answer. */
export default function JoinRequestsBar({ chatId, chatName }: { chatId: string; chatName: string }) {
  const { colors } = useAppTheme();
  const { requests, reload } = useGroupChatRequests(chatId, true);
  const [isOpen, setIsOpen] = useState(false);
  const text = requests.length === 1 ? `${requests[0].name} asked to join` : `${requests.length} requests to join`;
  return (
    <>
      {requests.length > 0 ? (
        <Pressable accessibilityRole="button" accessibilityLabel={text} accessibilityHint="Opens the requests" onPress={() => setIsOpen(true)} android_ripple={PROJECT_RIPPLE} style={[styles.bar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          <UserPlus size={18} color={colors.accentText} />
          <Text numberOfLines={1} style={[styles.text, { color: colors.text }]}>{text}</Text>
          <ChevronRight size={18} color={colors.mutedText} />
        </Pressable>
      ) : null}
      <RequestsSheet visible={isOpen} chatId={chatId} chatName={chatName} onClose={() => { setIsOpen(false); void reload(); }} />
    </>
  );
}

const styles = StyleSheet.create({
  bar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  text: { flex: 1, fontSize: 14, fontWeight: '600' },
});
