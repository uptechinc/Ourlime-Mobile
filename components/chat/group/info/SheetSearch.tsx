import { TextInput } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type SheetSearchProps = { value: string; onChange: (value: string) => void; placeholder: string };

/** The search box at the top of a sheet's list. */
export default function SheetSearch({ value, onChange, placeholder }: SheetSearchProps) {
  const { colors } = useAppTheme();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={colors.mutedText}
      accessibilityLabel={placeholder}
      autoCapitalize="none"
      autoCorrect={false}
      maxLength={100}
      style={{ minHeight: 48, marginHorizontal: 16, marginVertical: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, fontSize: 16, color: colors.text, backgroundColor: colors.input, borderColor: colors.border }}
    />
  );
}
