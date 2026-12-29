import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { PROJECT_ACTION_GREEN, PROJECT_RIPPLE, ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { localDateKey, parseDateKey } from '@/lib/services/ProjectDateRules';

type MonthGridProps = {
  /** 'YYYY-MM-DD' or ''. The grid opens on its month, or on this month. */
  value: string;
  /** Days before this one cannot be chosen ('YYYY-MM-DD'). */
  minimum?: string;
  onSelect: (value: string) => void;
};

const WEEKDAYS = [{ id: 'mon', label: 'M' }, { id: 'tue', label: 'T' }, { id: 'wed', label: 'W' }, { id: 'thu', label: 'T' }, { id: 'fri', label: 'F' }, { id: 'sat', label: 'S' }, { id: 'sun', label: 'S' }];

/** One month of 44 dp days with arrows. Weeks start on Monday, as everywhere in projects. */
export default function MonthGrid({ value, minimum = '', onSelect }: MonthGridProps) {
  const { colors } = useAppTheme();
  const today = localDateKey();
  const [month, setMonth] = useState(() => { const start = parseDateKey(value) ?? parseDateKey(minimum > today ? minimum : today) ?? new Date(); return new Date(start.getFullYear(), start.getMonth(), 1); });
  const weeks = useMemo(() => {
    const count = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    const cells: (Date | null)[] = [
      ...Array.from({ length: (month.getDay() + 6) % 7 }, () => null),
      ...Array.from({ length: count }, (_, index) => new Date(month.getFullYear(), month.getMonth(), index + 1)),
    ];
    while (cells.length % 7 !== 0) cells.push(null);
    const rows = Array.from({ length: cells.length / 7 }, (_, index) => cells.slice(index * 7, index * 7 + 7));
    // Weeks that are over before the first day that can be chosen would only push it down.
    const open = rows.filter((week) => !minimum || week.some((day) => day !== null && localDateKey(day) >= minimum));
    return open.length > 0 ? open : rows;
  }, [minimum, month]);

  const handleStep = (step: 1 | -1): void => setMonth((current) => new Date(current.getFullYear(), current.getMonth() + step, 1));
  return (
    <View style={styles.grid}>
      <View style={styles.header}>
        <ProjectIconButton accessibilityLabel="Previous month" size={44} onPress={() => handleStep(-1)}><ChevronLeft size={20} color={colors.icon} /></ProjectIconButton>
        <Text accessibilityLiveRegion="polite" style={[styles.month, { color: colors.text }]}>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</Text>
        <ProjectIconButton accessibilityLabel="Next month" size={44} onPress={() => handleStep(1)}><ChevronRight size={20} color={colors.icon} /></ProjectIconButton>
      </View>
      <View style={styles.week} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {WEEKDAYS.map((day) => <Text key={day.id} style={[styles.weekday, { color: colors.mutedText }]}>{day.label}</Text>)}
      </View>
      {weeks.map((week, weekIndex) => (
        <View key={weekIndex} style={styles.week}>
          {week.map((day, dayIndex) => {
            if (!day) return <View key={dayIndex} style={styles.day} />;
            const key = localDateKey(day);
            const isSelected = key === value;
            const isDisabled = Boolean(minimum) && key < minimum;
            return (
              <Pressable
                key={`${key}:${isSelected ? 'on' : 'off'}`}
                accessibilityRole="button"
                accessibilityLabel={`${day.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}${key === today ? ', today' : ''}`}
                accessibilityState={{ selected: isSelected, disabled: isDisabled }}
                disabled={isDisabled}
                onPress={() => onSelect(key)}
                android_ripple={{ ...PROJECT_RIPPLE, borderless: true }}
                style={styles.day}
              >
                <View style={[styles.circle, isSelected ? { backgroundColor: PROJECT_ACTION_GREEN } : key === today ? { borderWidth: 1, borderColor: colors.accent } : null]}>
                  <Text style={{ color: isSelected ? '#ffffff' : isDisabled ? colors.disabledText : colors.text, fontSize: 15, fontWeight: isSelected || key === today ? '700' : '500' }}>{day.getDate()}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { paddingHorizontal: 8 },
  header: { flexDirection: 'row', alignItems: 'center' },
  month: { flex: 1, textAlign: 'center', fontSize: 15, fontWeight: '700' },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '600', paddingVertical: 4 },
  day: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  circle: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
});
