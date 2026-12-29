import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

export type QuickAction = { label: string; Icon: LucideIcon; onPress: () => void };

/** Up to four actions side by side, an icon with its name below. A single one is a lower button, so it is not a large empty tile. */
export default function QuickActions({ actions }: { actions: readonly QuickAction[] }) {
  const { colors } = useAppTheme();
  if (actions.length === 0) return null;
  const isSingle = actions.length === 1;
  return (
    <View style={styles.row}>
      {actions.map(({ label, Icon, onPress }) => (
        <Pressable key={label} accessibilityRole="button" onPress={onPress} android_ripple={{ color: colors.border }} style={[styles.action, isSingle && styles.single, { backgroundColor: colors.control }]}>
          <Icon size={20} color={colors.accentText} />
          <Text numberOfLines={1} style={{ color: colors.text, fontSize: isSingle ? 14 : 12, fontWeight: '600' }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 12 },
  action: { flex: 1, minHeight: 60, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 4, borderRadius: 12, overflow: 'hidden' },
  single: { minHeight: 44, flexDirection: 'row', gap: 8, paddingHorizontal: 16 },
});
