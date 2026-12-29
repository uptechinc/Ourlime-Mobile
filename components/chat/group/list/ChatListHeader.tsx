import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SquarePen, Search, X } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type ChatListHeaderProps = {
  search: string;
  onChangeSearch: (search: string) => void;
  onNewPress: () => void;
};

export function ChatListHeader({ search, onChangeSearch, onNewPress }: ChatListHeaderProps) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.header}>
      <View style={styles.titleRow}>
        <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>Chats</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="New chat, community or group" onPress={onNewPress} android_ripple={{ color: colors.control, borderless: true }} style={styles.iconButton}>
          <SquarePen size={22} color={colors.accentText} />
        </Pressable>
      </View>
      <View style={[styles.search, { backgroundColor: colors.control }]}>
        <Search size={20} color={colors.mutedText} />
        <TextInput
          value={search}
          onChangeText={onChangeSearch}
          placeholder="Names and last messages"
          placeholderTextColor={colors.mutedText}
          accessibilityLabel="Search chats by name or last message"
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          style={[styles.input, { color: colors.text }]}
        />
        {search ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => onChangeSearch('')} style={styles.clear}>
            <X size={20} color={colors.icon} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

type ChatSelectionHeaderProps = {
  count: number;
  isEverythingSelected: boolean;
  onToggleAll: () => void;
  onClose: () => void;
};

/** Takes the header's place while chats are being chosen. */
export function ChatSelectionHeader({ count, isEverythingSelected, onToggleAll, onClose }: ChatSelectionHeaderProps) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.selection, { borderBottomColor: colors.border }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Stop choosing chats" onPress={onClose} android_ripple={{ color: colors.control, borderless: true }} style={styles.iconButton}>
        <X size={24} color={colors.icon} />
      </Pressable>
      <Text accessibilityLiveRegion="polite" style={[styles.count, { color: colors.text }]}>{count} selected</Text>
      <Pressable accessibilityRole="button" onPress={onToggleAll} style={styles.textButton}>
        <Text style={{ color: colors.accentText, fontSize: 16, fontWeight: '700' }}>{isEverythingSelected ? 'Deselect all' : 'Select all'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 8, gap: 8 },
  titleRow: { minHeight: 44, flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1, fontSize: 24, fontWeight: '800' },
  iconButton: { width: 44, height: 44, marginRight: -8, alignItems: 'center', justifyContent: 'center' },
  search: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 12, borderRadius: 12 },
  input: { flex: 1, minHeight: 44, paddingVertical: 0, fontSize: 16 },
  clear: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  selection: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  count: { flex: 1, fontSize: 20, fontWeight: '800' },
  textButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 8 },
});
