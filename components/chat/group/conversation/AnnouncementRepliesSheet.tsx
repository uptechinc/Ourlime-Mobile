import { useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, TextInput, View } from 'react-native';
import { Send, Trash2 } from 'lucide-react-native';
import MessageText from '@/components/chat/MessageText';
import { describeGroupMessage, formatReadTime } from '@/components/chat/group/conversation/conversationRules';
import { useAnnouncementReplies } from '@/components/chat/group/conversation/useAnnouncementReplies';
import SheetNote from '@/components/chat/group/info/SheetNote';
import { ProjectButton, ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import CustomModal from '@/components/ui/CustomModal';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { GROUP_CHAT_LIMITS, type GroupAnnouncementReply, type GroupMessage } from '@/lib/types/groupChat';

type AnnouncementRepliesSheetProps = { chatId: string; message: GroupMessage; userId: string; isAdmin: boolean; onClose: () => void };

/** The replies below one announcement. Everyone in the Community may answer, and only this sheet shows them. */
export default function AnnouncementRepliesSheet({ chatId, message, userId, isAdmin, onClose }: AnnouncementRepliesSheetProps) {
  const { colors } = useAppTheme();
  const { replies, isLoading, errorMessage, isSending, send, remove, reload } = useAnnouncementReplies(chatId, message.id);
  const [text, setText] = useState('');
  const [asking, setAsking] = useState<GroupAnnouncementReply | null>(null);
  const canSend = text.trim() !== '' && !isSending;

  const handleSend = async (): Promise<void> => {
    if (canSend && await send(text.trim())) setText('');
  };

  return (
    <PickerSheet visible isTall title="Replies" onClose={onClose}>
      <Text numberOfLines={2} style={[styles.quote, { color: colors.secondaryText, backgroundColor: colors.control }]}>{describeGroupMessage(message)}</Text>
      <FlatList
        style={styles.fill}
        // Newest at the bottom, next to the box.
        inverted={replies.length > 0}
        data={[...replies].reverse()}
        keyExtractor={(reply) => reply.id}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => (
          <View style={styles.reply}>
            <UserAvatar userId={item.senderId} profileImage={item.senderImage} firstName={item.senderName} size={32} />
            <View style={styles.copy}>
              <Text style={{ color: colors.mutedText, fontSize: 13 }}><Text style={{ color: colors.text, fontWeight: '700' }}>{item.senderId === userId ? 'You' : item.senderName || 'Someone'}</Text>  {formatReadTime(item.timestamp)}</Text>
              {item.isDeletedForEveryone
                ? <Text style={{ color: colors.mutedText, fontSize: 14, fontStyle: 'italic' }}>{item.deletedBy ? 'A group admin removed this reply' : 'This reply was deleted'}</Text>
                : <MessageText text={item.message} color={colors.text} linkColor={colors.accentText} />}
            </View>
            {!item.isDeletedForEveryone && (isAdmin || item.senderId === userId) ? <ProjectIconButton size={44} accessibilityLabel={`Delete reply from ${item.senderId === userId ? 'you' : item.senderName}`} onPress={() => setAsking(item)}><Trash2 size={18} color={colors.icon} /></ProjectIconButton> : null}
          </View>
        )}
        ListEmptyComponent={isLoading ? <ActivityIndicator accessibilityLabel="Loading the replies" color={colors.accent} style={styles.loading} /> : errorMessage ? (
          <View style={styles.error}><SheetNote text={errorMessage} /><ProjectButton isCompact variant="secondary" label="Try again" onPress={reload} /></View>
        ) : <SheetNote text="No replies yet." />}
      />
      <View style={[styles.box, { borderTopColor: colors.border }]}>
        <TextInput value={text} onChangeText={setText} multiline maxLength={GROUP_CHAT_LIMITS.announcementReplyLength} placeholder="Write a reply" placeholderTextColor={colors.mutedText} accessibilityLabel="Write a reply" style={[styles.input, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]} />
        <ProjectIconButton size={48} accessibilityLabel="Send reply" isDisabled={!canSend} onPress={() => void handleSend()}>{isSending ? <ActivityIndicator color={colors.accent} /> : <Send size={22} color={colors.accentText} />}</ProjectIconButton>
      </View>
      <CustomModal
        visible={asking !== null} type="danger" title="Delete this reply?" message="Everyone sees that a reply was deleted." confirmText="Delete" cancelText="Cancel"
        onConfirm={() => { if (asking) void remove(asking.id); setAsking(null); }} onClose={() => setAsking(null)}
      />
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  quote: { marginHorizontal: 16, marginBottom: 8, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, fontSize: 14, lineHeight: 20 },
  reply: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  loading: { paddingVertical: 24 },
  error: { alignItems: 'center' },
  box: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, paddingHorizontal: 12, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: 48, maxHeight: 120, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 },
});
