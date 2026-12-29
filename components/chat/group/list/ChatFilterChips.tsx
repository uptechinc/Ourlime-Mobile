import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ChatListFilter } from '@/lib/messaging/chatList';

const FILTERS: readonly { value: ChatListFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'communities', label: 'Communities' },
  { value: 'archived', label: 'Archived' },
];

type ChatFilterChipsProps = {
  value: ChatListFilter;
  /** Shown beside the label when above zero. */
  counts: { [filter in ChatListFilter]?: number };
  onChange: (filter: ChatListFilter) => void;
};

export default function ChatFilterChips({ value, counts, onChange }: ChatFilterChipsProps) {
  const { colors } = useAppTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityRole="tablist" style={styles.strip} contentContainerStyle={styles.content}>
      {FILTERS.map(({ value: filter, label }) => {
        const isSelected = filter === value;
        const count = counts[filter] ?? 0;
        return (
          <Pressable
            key={filter}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={count > 0 ? `${label}, ${count}` : label}
            onPress={() => onChange(filter)}
            hitSlop={{ top: 6, bottom: 6 }}
            style={[styles.chip, { backgroundColor: isSelected ? colors.successSurface : colors.control, borderColor: isSelected ? colors.accent : colors.control }]}
          >
            <Text style={{ color: isSelected ? colors.successText : colors.secondaryText, fontSize: 14, fontWeight: '700' }}>{count > 0 ? `${label} ${count > 99 ? '99+' : count}` : label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: { flexGrow: 0 },
  content: { gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  chip: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 18, borderWidth: 1 },
});
