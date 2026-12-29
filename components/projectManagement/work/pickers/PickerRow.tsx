import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type PickerRowProps = {
  label: string;
  detail?: string;
  leading?: ReactNode;
  /** Text or a control at the end of the row, before the tick. */
  trailing?: ReactNode;
  isSelected?: boolean;
  isDisabled?: boolean;
  /** checkbox when several rows can be on, radio (the default) when one can, button when the row does something. */
  role?: 'radio' | 'checkbox' | 'button';
  accessibilityLabel?: string;
  onPress: () => void;
};

/** One choice in a picker: 48 dp, a tick at the end when it is chosen. */
export default function PickerRow({ label, detail, leading, trailing, isSelected = false, isDisabled = false, role = 'radio', accessibilityLabel, onPress }: PickerRowProps) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel ?? (detail ? `${label}, ${detail}` : label)}
      accessibilityState={role === 'button' ? { disabled: isDisabled } : { checked: isSelected, disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      android_ripple={PROJECT_RIPPLE}
      style={[styles.row, { opacity: isDisabled ? 0.5 : 1 }]}
    >
      {leading ? <View style={styles.leading}>{leading}</View> : null}
      <View style={styles.copy}>
        <Text numberOfLines={1} style={{ color: colors.text, fontSize: 16, fontWeight: isSelected ? '700' : '500' }}>{label}</Text>
        {detail ? <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 13 }}>{detail}</Text> : null}
      </View>
      {trailing ? <View>{trailing}</View> : null}
      {isSelected ? <Check size={20} color={colors.accentText} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 4 },
  leading: { width: 32, alignItems: 'center' },
  copy: { flex: 1, minWidth: 0 },
});
