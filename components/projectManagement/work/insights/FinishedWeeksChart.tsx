import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { ON_TIME_FILL, taskWord, type OpenFiltered } from '@/components/projectManagement/work/insights/dashboardParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { DashboardWeek } from '@/lib/services/ProjectDashboardRules';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';

type FinishedWeeksChartProps = { weeks: DashboardWeek[]; onOpenFiltered: OpenFiltered };
const PLOT_HEIGHT = 120;
const LABEL_SPACE = 20;
const WIDEST_BAR = 24;
const CORNER = 4;

/** A bar that is square at the bottom and rounded at the top. */
function barPath(x: number, width: number, height: number): string {
  const top = PLOT_HEIGHT - height;
  const radius = Math.min(CORNER, height, width / 2);
  return `M${x} ${PLOT_HEIGHT}V${top + radius}Q${x} ${top} ${x + radius} ${top}H${x + width - radius}Q${x + width} ${top} ${x + width} ${top + radius}V${PLOT_HEIGHT}Z`;
}

/** Tasks finished in each of the last eight weeks. Every bar carries its number, so there is no axis to read; the whole column is the button. */
export default function FinishedWeeksChart({ weeks, onOpenFiltered }: FinishedWeeksChartProps) {
  const { colors } = useAppTheme();
  const [width, setWidth] = useState(0);
  const largest = Math.max(1, ...weeks.map((week) => week.count));
  const column = width / Math.max(1, weeks.length);
  const barWidth = Math.min(WIDEST_BAR, column * 0.6);
  const heightOf = (count: number): number => (count === 0 ? 0 : Math.max(CORNER, (count / largest) * (PLOT_HEIGHT - LABEL_SPACE)));
  return (
    <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height: PLOT_HEIGHT + LABEL_SPACE + 4 }}>
      {width > 0 ? (
        <>
          <Svg width={width} height={PLOT_HEIGHT + 1} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {weeks.map((week, index) => (week.count > 0 ? <Path key={week.weekStart} d={barPath(index * column + (column - barWidth) / 2, barWidth, heightOf(week.count))} fill={ON_TIME_FILL} /> : null))}
            <Line x1={0} x2={width} y1={PLOT_HEIGHT + 0.5} y2={PLOT_HEIGHT + 0.5} stroke={colors.border} strokeWidth={1} />
          </Svg>
          <View style={[StyleSheet.absoluteFill, styles.columns]}>
            {weeks.map((week, index) => {
              const isThisWeek = index === weeks.length - 1;
              // Every second date fits a narrow phone; the last column is always named.
              const label = isThisWeek ? 'Now' : (weeks.length - 1 - index) % 2 === 1 ? '' : projectInsightRules.shortDate(week.weekStart);
              return (
                <Pressable
                  key={week.weekStart}
                  accessibilityRole="button"
                  accessibilityLabel={`${isThisWeek ? 'This week' : `${projectInsightRules.shortDate(week.weekStart)} to ${projectInsightRules.shortDate(week.weekEnd)}`}: ${taskWord(week.count)} finished`}
                  accessibilityState={{ disabled: week.count === 0 }}
                  disabled={week.count === 0}
                  onPress={() => onOpenFiltered(week.filter)}
                  style={styles.column}
                >
                  <Text style={[styles.count, { color: week.count > 0 ? colors.text : colors.mutedText, bottom: LABEL_SPACE + 6 + heightOf(week.count) }]}>{week.count}</Text>
                  <Text numberOfLines={1} style={[styles.label, { width: column * 2, left: -column / 2, color: colors.mutedText }]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  columns: { flexDirection: 'row' },
  column: { flex: 1 },
  count: { position: 'absolute', left: 0, right: 0, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  label: { position: 'absolute', bottom: 0, fontSize: 12, textAlign: 'center' },
});
