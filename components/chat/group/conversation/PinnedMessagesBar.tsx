import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Pin } from 'lucide-react-native';
import { describeGroupMessage } from '@/components/chat/group/conversation/conversationRules';
import { PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GroupTimelineMessage } from '@/lib/messaging/groupTimeline';

type PinnedMessagesBarProps = { messages: readonly GroupTimelineMessage[]; onOpen: (messageId: string) => void };

/** Under the header: a tap goes to the pinned message, and the next tap to the one pinned before it. */
export default function PinnedMessagesBar({ messages, onOpen }: PinnedMessagesBarProps) {
  const { colors } = useAppTheme();
  const [index, setIndex] = useState(0);
  if (messages.length === 0) return null;
  const position = index % messages.length;
  const message = messages[position];
  const text = `${message.importedBy ? 'Imported: ' : ''}${describeGroupMessage(message)}`;
  const count = messages.length > 1 ? `${position + 1} of ${messages.length}` : '';

  const handlePress = (): void => {
    onOpen(message.id);
    setIndex(position + 1);
  };

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Pinned message${count ? ` ${count}` : ''}: ${text}`} onPress={handlePress} android_ripple={PROJECT_RIPPLE} style={[styles.bar, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
      <Pin size={18} color={colors.accentText} />
      <View style={styles.copy}><Text numberOfLines={1} style={{ color: colors.text, fontSize: 14 }}>{text}</Text></View>
      {count ? <Text style={{ color: colors.mutedText, fontSize: 12 }}>{count}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  copy: { flex: 1, minWidth: 0 },
});
