import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type SelectableRowProps = { label: string; isSelected: boolean; isDisabled: boolean; onToggle: () => void; children: ReactNode };

/** A message while messages are being chosen: a tap anywhere on the row chooses it. */
export default function SelectableRow({ label, isSelected, isDisabled, onToggle, children }: SelectableRowProps) {
    const { colors } = useAppTheme();
    return (
        <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={label}
            accessibilityState={{ checked: isSelected, disabled: isDisabled }}
            disabled={isDisabled}
            onPress={onToggle}
            style={[styles.row, { backgroundColor: isSelected ? colors.successSurface : 'transparent' }]}
        >
            <View style={[styles.mark, { borderColor: isSelected ? '#047857' : colors.icon, backgroundColor: isSelected ? '#047857' : 'transparent', opacity: isDisabled ? 0 : 1 }]}>
                {isSelected ? <Check size={14} color="#ffffff" strokeWidth={3} /> : null}
            </View>
            <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.message}>{children}</View>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    row: { minHeight: 44, flexDirection: 'row', alignItems: 'center' },
    mark: { width: 24, height: 24, marginLeft: 12, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
    message: { flex: 1 },
});
