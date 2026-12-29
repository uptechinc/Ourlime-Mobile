import { StyleSheet, Text, View } from 'react-native';
import { Copy, Forward, Star, StarOff, Trash2, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type SelectionHeaderProps = { count: number; onClose: () => void };

/** In place of the chat's header while messages are chosen. */
export function MessageSelectionHeader({ count, onClose }: SelectionHeaderProps) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
      <ProjectIconButton size={44} accessibilityLabel="Stop choosing" onPress={onClose}><X size={24} color={colors.icon} /></ProjectIconButton>
      <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={{ marginLeft: 8, color: colors.text, fontSize: 17, fontWeight: '800' }}>{count === 0 ? 'Choose messages' : `${count} chosen`}</Text>
    </View>
  );
}

type MessageSelectionBarProps = {
  count: number;
  canForward: boolean;
  isEverythingStarred: boolean;
  onForward: () => void;
  onToggleStar: () => void;
  onCopy: () => void;
  onDelete: () => void;
};

/** What to do with the chosen messages, in place of the message box. */
export default function MessageSelectionBar({ count, canForward, isEverythingStarred, onForward, onToggleStar, onCopy, onDelete }: MessageSelectionBarProps) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const isEmpty = count === 0;
  return (
    <View style={[styles.bar, { paddingBottom: insets.bottom + 4, backgroundColor: colors.surface, borderTopColor: colors.border }]}>
      <ProjectIconButton accessibilityLabel="Forward" accessibilityHint={canForward || isEmpty ? undefined : 'Polls, events and tasks cannot be forwarded'} isDisabled={isEmpty || !canForward} onPress={onForward}><Forward size={22} color={colors.icon} /></ProjectIconButton>
      <ProjectIconButton accessibilityLabel="Copy" isDisabled={isEmpty} onPress={onCopy}><Copy size={22} color={colors.icon} /></ProjectIconButton>
      <ProjectIconButton accessibilityLabel={isEverythingStarred ? 'Unstar' : 'Star'} isDisabled={isEmpty} onPress={onToggleStar}>{isEverythingStarred ? <StarOff size={22} color={colors.icon} /> : <Star size={22} color={colors.icon} />}</ProjectIconButton>
      <ProjectIconButton accessibilityLabel="Delete" isDisabled={isEmpty} onPress={onDelete}><Trash2 size={22} color={colors.destructiveText} /></ProjectIconButton>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: 60, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, borderBottomWidth: StyleSheet.hairlineWidth },
  bar: { flexDirection: 'row', justifyContent: 'space-around', paddingTop: 4, borderTopWidth: StyleSheet.hairlineWidth },
});
