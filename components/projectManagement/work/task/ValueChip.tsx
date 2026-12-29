import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type ValueChipProps = {
  icon: ReactNode;
  /** The value, or what to set when there is none yet ("Due date"). */
  label: string;
  /** What the value is, for screen readers ("Status"). */
  name: string;
  isEmpty?: boolean;
  onPress: () => void;
};

/** One value as a 44 dp chip that opens its picker: New task and quick add rows. */
export default function ValueChip({ icon, label, name, isEmpty = false, onPress }: ValueChipProps) {
  const { colors } = useAppTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={isEmpty ? `${name}, not set` : `${name}: ${label}`} onPress={onPress} android_ripple={PROJECT_RIPPLE} style={[styles.chip, { borderColor: colors.border, backgroundColor: isEmpty ? colors.surface : colors.control }]}>
      {icon}
      <Text numberOfLines={1} style={{ flexShrink: 1, color: isEmpty ? colors.mutedText : colors.text, fontSize: 14, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({ chip: { minHeight: 44, maxWidth: 220, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, overflow: 'hidden' } });
