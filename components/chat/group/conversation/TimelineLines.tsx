import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type LineProps = { children: ReactNode; isHeading?: boolean };

/** The day, or something that happened in the chat: a small centred label. */
export function TimelineLabel({ children, isHeading = false }: LineProps) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.label}>
      <Text accessibilityRole={isHeading ? 'header' : 'text'} style={[styles.labelText, { color: colors.mutedText, backgroundColor: colors.control, fontWeight: isHeading ? '700' : '500' }]}>{children}</Text>
    </View>
  );
}

export function NewMessagesLine() {
  const { colors } = useAppTheme();
  return (
    <View accessible accessibilityRole="text" accessibilityLabel="New messages" style={styles.newLine}>
      <View style={[styles.rule, { backgroundColor: colors.accent }]} />
      <Text style={[styles.newText, { color: colors.accentText }]}>New messages</Text>
      <View style={[styles.rule, { backgroundColor: colors.accent }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  label: { alignItems: 'center', paddingHorizontal: 24, paddingVertical: 8 },
  labelText: { fontSize: 12, lineHeight: 16, textAlign: 'center', borderRadius: 12, overflow: 'hidden', paddingHorizontal: 12, paddingVertical: 4 },
  newLine: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 8 },
  rule: { flex: 1, height: 1, opacity: 0.5 },
  newText: { fontSize: 12, fontWeight: '700' },
});
