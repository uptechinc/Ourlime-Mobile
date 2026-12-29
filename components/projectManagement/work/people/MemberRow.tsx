import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type MemberRowProps = { name: string; detail: string; leading: ReactNode; pill?: ReactNode; action?: ReactNode };

/** One person or invited address on the Team tab. */
export default function MemberRow({ name, detail, leading, pill, action }: MemberRowProps) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.row}>
      {leading}
      <View style={styles.copy}>
        <Text numberOfLines={1} style={{ color: colors.text, fontSize: 15, lineHeight: 20, fontWeight: '700' }}>{name}</Text>
        <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 13, lineHeight: 18 }}>{detail}</Text>
      </View>
      {pill ? <View>{pill}</View> : null}
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
  copy: { flex: 1, minWidth: 0 },
});
