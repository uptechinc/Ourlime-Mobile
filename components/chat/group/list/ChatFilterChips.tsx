import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { ListPlus } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ChatListFilter } from '@/lib/messaging/chatList';
import type { ChatList } from '@/lib/types/groupChat';

const FILTERS: readonly { value: ChatListFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
  { value: 'communities', label: 'Groups' },
  { value: 'archived', label: 'Archived' },
];

type Chip = { key: string; label: string; count: number; isSelected: boolean; onPress: () => void };

type ChatFilterChipsProps = {
  value: ChatListFilter;
  /** Shown beside the label when above zero. */
  counts: { [filter in ChatListFilter]?: number };
  /** The person's own lists, Favorites first. */
  lists: readonly ChatList[];
  /** The chosen list, which then takes the place of a filter. */
  listId: string;
  onChooseList: (listId: string) => void;
  onManageLists: () => void;
  onChange: (filter: ChatListFilter) => void;
};

export default function ChatFilterChips({ value, counts, lists, listId, onChooseList, onManageLists, onChange }: ChatFilterChipsProps) {
  const { colors } = useAppTheme();
  const filterChip = ({ value: filter, label }: (typeof FILTERS)[number]): Chip => ({ key: filter, label, count: counts[filter] ?? 0, isSelected: !listId && filter === value, onPress: () => onChange(filter) });
  const archived = FILTERS.filter((filter) => filter.value === 'archived');
  const chips: Chip[] = [
    ...FILTERS.filter((filter) => filter.value !== 'archived').map(filterChip),
    ...lists.map((list): Chip => ({ key: `list:${list.id}`, label: list.name, count: 0, isSelected: list.id === listId, onPress: () => onChooseList(list.id) })),
    ...archived.map(filterChip),
  ];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityRole="tablist" style={styles.strip} contentContainerStyle={styles.content}>
      {chips.map(({ key, label, count, isSelected, onPress }) => (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={count > 0 ? `${label}, ${count}` : label}
            onPress={onPress}
            onLongPress={onManageLists}
            hitSlop={{ top: 6, bottom: 6 }}
            style={[styles.chip, { backgroundColor: isSelected ? colors.successSurface : colors.control, borderColor: isSelected ? colors.accent : colors.control }]}
          >
            <Text style={{ color: isSelected ? colors.successText : colors.secondaryText, fontSize: 14, fontWeight: '700' }}>{count > 0 ? `${label} ${count > 99 ? '99+' : count}` : label}</Text>
          </Pressable>
      ))}
      <Pressable accessibilityRole="button" accessibilityLabel="Your lists" onPress={onManageLists} hitSlop={{ top: 6, bottom: 6 }} style={[styles.chip, { backgroundColor: colors.control, borderColor: colors.control }]}>
        <ListPlus size={18} color={colors.icon} />
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  strip: { flexGrow: 0 },
  content: { gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  chip: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 18, borderWidth: 1 },
});
