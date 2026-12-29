import type { LucideIcon } from 'lucide-react-native';
import { Archive, ArchiveRestore, Bell, BellOff, Ellipsis, ListPlus, MailOpen, MessageCircle, Pin, PinOff, Trash2 } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ChatSelection } from '@/lib/messaging/chatList';

type ChatSelectionBarProps = {
  selection: ChatSelection;
  onPin: () => void;
  onArchive: () => void;
  onRead: () => void;
  onMute: () => void;
  onList: () => void;
  /** 1:1 chats only: "Delete". */
  onDelete: () => void;
  /** A community chat is chosen: clearing and leaving are separate things. */
  onMore: () => void;
};

/** Labelled actions for the chosen chats; a label always says what the tap will do. */
export default function ChatSelectionBar({ selection, onPin, onArchive, onRead, onMute, onList, onDelete, onMore }: ChatSelectionBarProps) {
  const { colors } = useAppTheme();
  const noun = selection.people + selection.communityChats === 1 ? 'chat' : 'chats';
  const actions: { label: string; Icon: LucideIcon; onPress: () => void; isDestructive?: boolean }[] = [
    { label: selection.allPinned ? 'Unpin' : 'Pin', Icon: selection.allPinned ? PinOff : Pin, onPress: onPin },
    { label: selection.allArchived ? 'Unarchive' : 'Archive', Icon: selection.allArchived ? ArchiveRestore : Archive, onPress: onArchive },
    { label: selection.anyUnread ? 'Read' : 'Unread', Icon: selection.anyUnread ? MailOpen : MessageCircle, onPress: onRead },
    { label: selection.allMuted ? 'Unmute' : 'Mute', Icon: selection.allMuted ? Bell : BellOff, onPress: onMute },
    { label: 'List', Icon: ListPlus, onPress: onList },
    selection.communityChats > 0
      ? { label: 'More', Icon: Ellipsis, onPress: onMore }
      : { label: 'Delete', Icon: Trash2, onPress: onDelete, isDestructive: true },
  ];
  return (
    <View style={[styles.bar, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
      {actions.map(({ label, Icon, onPress, isDestructive }) => (
        <Pressable key={label} accessibilityRole="button" accessibilityLabel={label === 'More' ? 'More actions' : label === 'List' ? `Add ${noun} to a list` : label === 'Read' || label === 'Unread' ? `Mark ${noun} as ${label.toLowerCase()}` : `${label} ${noun}`} onPress={onPress} android_ripple={{ color: colors.control }} style={styles.action}>
          <Icon size={22} color={isDestructive ? colors.destructiveText : colors.icon} />
          <Text numberOfLines={1} style={{ color: isDestructive ? colors.destructiveText : colors.secondaryText, fontSize: 12, fontWeight: '600' }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth },
  action: { flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 4 },
});
