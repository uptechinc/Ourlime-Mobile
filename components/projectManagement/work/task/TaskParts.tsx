import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PROJECT_GUTTER, PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type TaskValueRowProps = {
  label: string;
  /** '' shows the empty text, muted. */
  value: string;
  emptyText?: string;
  icon: ReactNode;
  tone?: 'default' | 'warning' | 'danger';
  /** A person who may not change it sees the value but cannot open the row. */
  isDisabled?: boolean;
  onPress: () => void;
};

/** One value of a task: icon, name, value. The whole row opens its picker. */
export function TaskValueRow({ label, value, emptyText = 'None', icon, tone = 'default', isDisabled = false, onPress }: TaskValueRowProps) {
  const { colors } = useAppTheme();
  const color = !value ? colors.mutedText : tone === 'danger' ? colors.destructiveText : tone === 'warning' ? colors.warningText : colors.text;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${value || emptyText}`} accessibilityHint={isDisabled ? undefined : 'Changes it'} accessibilityState={{ disabled: isDisabled }} disabled={isDisabled} onPress={onPress} android_ripple={PROJECT_RIPPLE} style={styles.row}>
      <View style={styles.icon}>{icon}</View>
      <Text numberOfLines={2} style={[styles.label, { color: colors.mutedText }]}>{label}</Text>
      <Text numberOfLines={2} style={[styles.value, { color, fontWeight: value ? '600' : '400' }]}>{value || emptyText}</Text>
    </Pressable>
  );
}

type TaskSectionProps = { title: string; detail?: string; action?: ReactNode; children: ReactNode };

/** A titled part of the task, set apart by a line. */
export function TaskSection({ title, detail, action, children }: TaskSectionProps) {
  const { colors } = useAppTheme();
  return (
    <View style={[styles.section, { borderTopColor: colors.border }]}>
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>{title}</Text>
        {detail ? <Text style={{ flex: 1, color: colors.mutedText, fontSize: 13 }}>{detail}</Text> : <View style={{ flex: 1 }} />}
        {action}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: PROJECT_GUTTER, paddingVertical: 4 },
  icon: { width: 24, alignItems: 'center' },
  label: { width: '28%', minWidth: 88, fontSize: 14 },
  value: { flex: 1, minWidth: 0, fontSize: 16 },
  section: { marginTop: 12, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth },
  heading: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: PROJECT_GUTTER },
});
