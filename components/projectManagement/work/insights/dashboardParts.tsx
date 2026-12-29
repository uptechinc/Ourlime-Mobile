import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PROJECT_RIPPLE, ProjectSection } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ProjectTaskFilter } from '@/lib/services/ProjectTaskFilterRules';

export type OpenFiltered = (filter: Partial<ProjectTaskFilter>) => void;

/** Checked together for colour blindness and contrast on the light and the dark surface (dataviz validator: 8.6 deutan, 32 normal vision). */
export const ON_TIME_FILL = '#059669';
export const OVERDUE_FILL = '#dc2626';
export const taskWord = (count: number): string => `${count} ${count === 1 ? 'task' : 'tasks'}`;

type DashboardCardProps = { title: string; note?: string; children: ReactNode };

export function DashboardCard({ title, note, children }: DashboardCardProps) {
  const { colors } = useAppTheme();
  return (
    <ProjectSection style={{ gap: 4 }}>
      <Text accessibilityRole="header" style={{ color: colors.text, fontSize: 16, fontWeight: '800' }}>{title}</Text>
      {children}
      {note ? <Text style={{ color: colors.mutedText, fontSize: 13, lineHeight: 18 }}>{note}</Text> : null}
    </ProjectSection>
  );
}

type BarPart = { count: number; fill: string };
type CountRowProps = {
  icon: ReactNode;
  name: string;
  /** Drawn in order from the left. */
  parts: BarPart[];
  /** The longest bar of the card. */
  largest: number;
  /** The number at the end; the parts added up when left out. */
  value?: string;
  /** Under the name, such as "2 overdue". */
  detail?: string;
  accessibilityLabel: string;
  onPress: () => void;
};

/** Name, bar and number on one line; the whole row opens the tasks behind it. */
export function CountRow({ icon, name, parts, largest, value, detail, accessibilityLabel, onPress }: CountRowProps) {
  const { colors } = useAppTheme();
  const total = parts.reduce((sum, part) => sum + part.count, 0);
  const filled = parts.filter((part) => part.count > 0);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${accessibilityLabel}. See the tasks`} accessibilityState={{ disabled: total === 0 }} disabled={total === 0} onPress={onPress} android_ripple={PROJECT_RIPPLE} style={styles.row}>
      <View style={styles.icon}>{icon}</View>
      <View style={styles.name}>
        <Text numberOfLines={2} style={{ color: colors.text, fontSize: 14, fontWeight: '600' }}>{name}</Text>
        {detail ? <Text numberOfLines={1} style={{ color: colors.destructiveText, fontSize: 12 }}>{detail}</Text> : null}
      </View>
      <View style={styles.track}>
        {filled.map((part, index) => <View key={part.fill} style={[styles.part, index === filled.length - 1 && styles.end, { backgroundColor: part.fill, width: `${(part.count / Math.max(1, largest)) * 96}%` }]} />)}
      </View>
      <Text numberOfLines={1} style={[styles.value, { color: total > 0 ? colors.text : colors.mutedText }]}>{value ?? total}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 8, overflow: 'hidden' },
  icon: { width: 24, alignItems: 'center' },
  name: { width: '32%', minWidth: 96 },
  track: { flex: 1, minWidth: 0, height: 12, flexDirection: 'row', gap: 2 },
  part: { height: 12, minWidth: 4 },
  end: { borderTopRightRadius: 4, borderBottomRightRadius: 4 },
  value: { minWidth: 32, fontSize: 14, fontWeight: '700', textAlign: 'right', fontVariant: ['tabular-nums'] },
});
