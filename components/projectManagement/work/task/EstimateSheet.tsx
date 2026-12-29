import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type EstimateSheetProps = { visible: boolean; hours: number; onChange: (hours: number) => void; onClose: () => void };
const HOUR_LIMIT = 10000;

/** Mounted only while open. Empty means no estimate. */
export default function EstimateSheet(props: EstimateSheetProps) {
  return props.visible ? <EstimateContent {...props} /> : null;
}

function EstimateContent({ hours, onChange, onClose }: EstimateSheetProps) {
  const { colors } = useAppTheme();
  const [text, setText] = useState(hours ? String(hours) : '');
  const value = Number(text.trim().replace(',', '.') || '0');
  const isValid = Number.isFinite(value) && value >= 0 && value <= HOUR_LIMIT;
  const handleDone = (): void => {
    if (!isValid) return;
    onClose();
    if (value !== hours) onChange(value);
  };
  return (
    <PickerSheet visible title="Estimate" onClose={onClose} actionLabel="Done" onAction={handleDone} isActionDisabled={!isValid}>
      <View style={styles.row}>
        <TextInput value={text} onChangeText={setText} onSubmitEditing={handleDone} autoFocus keyboardType="decimal-pad" maxLength={8} placeholder="0" placeholderTextColor={colors.mutedText} accessibilityLabel="Estimated hours" style={[styles.input, { color: colors.text, backgroundColor: colors.input, borderColor: isValid ? colors.border : colors.destructiveText }]} />
        <Text style={{ color: colors.mutedText, fontSize: 16 }}>hours</Text>
      </View>
      {isValid ? null : <Text accessibilityRole="alert" style={{ color: colors.destructiveText, fontSize: 14, paddingHorizontal: 16 }}>Enter hours as a number, such as 1.5.</Text>}
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  input: { width: 120, minHeight: 48, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 },
});
