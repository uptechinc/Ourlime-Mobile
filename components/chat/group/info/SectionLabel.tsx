import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type SectionLabelProps = { text: string; trailing?: ReactNode };

export default function SectionLabel({ text, trailing }: SectionLabelProps) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.row}>
      <Text accessibilityRole="header" style={{ flex: 1, color: colors.mutedText, fontSize: 14, fontWeight: '700' }}>{text}</Text>
      {trailing}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 32, flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 },
});
