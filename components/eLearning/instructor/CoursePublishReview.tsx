import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Check, X } from 'lucide-react-native';
import { ELearningButton, ELEARNING_ACTION_GREEN } from '@/components/eLearning/ELearningParts';
import CourseAccessibilityChecklist from '@/components/eLearning/instructor/CourseAccessibilityChecklist';
import type { AccessibilityCheck } from '@/lib/helpers/courseAccessibility';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';

export type CourseChecklistItem = { label: string; done: boolean };
export type CourseSummaryRow = { label: string; value: string };
/** A module or lesson that will not be open when the course is published. */
export type CourseScheduleRow = { key: string; title: string; detail: string };

type CoursePublishReviewProps = {
  summary: CourseSummaryRow[];
  checklist: CourseChecklistItem[];
  /** The course accessibility checklist (lib/helpers/courseAccessibility). */
  accessibilityChecks: AccessibilityCheck[];
  onEditCurriculum: () => void;
  /** Scheduled modules and lessons, soonest first; empty when everything opens on publication. */
  schedule?: CourseScheduleRow[];
};

/** The website's Publish step: the readiness checklist (what is still missing first) and a summary of the course. */
export default function CoursePublishReview({ summary, checklist, accessibilityChecks, onEditCurriculum, schedule = [] }: CoursePublishReviewProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const doneCount = checklist.filter((item) => item.done).length;
  const isReady = doneCount === checklist.length;
  return (
    <View style={styles.wrapper}>
      <View style={[styles.card, isReady ? styles.cardReady : null]}>
        <Text accessibilityRole="header" style={styles.heading}>{isReady ? 'Ready to publish' : 'Before you publish'}</Text>
        <Text style={styles.muted}>{doneCount} of {checklist.length} done{isReady ? '' : '. Go back to a step to finish the rest.'}</Text>
        {[...checklist].sort((left, right) => Number(left.done) - Number(right.done)).map((item) => (
          <View key={item.label} accessible accessibilityLabel={`${item.label}, ${item.done ? 'done' : 'not done'}`} style={styles.checkRow}>
            <View style={[styles.checkCircle, item.done ? styles.checkCircleDone : styles.checkCircleMissing]}>
              {item.done ? <Check size={13} strokeWidth={3} color="#ffffff" /> : <X size={13} strokeWidth={3} color={colors.destructiveText} />}
            </View>
            <Text style={[styles.checkLabel, !item.done && styles.checkLabelMissing]}>{item.label}</Text>
          </View>
        ))}
      </View>
      <CourseAccessibilityChecklist checks={accessibilityChecks} onEditCurriculum={onEditCurriculum} />
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>Release schedule</Text>
        {schedule.length === 0 ? (
          <Text style={styles.muted}>Everything opens as soon as the course is published.</Text>
        ) : (
          <>
            <Text style={styles.muted}>Learners see these titles but not their content until they open. Times are in this device’s time zone.</Text>
            {schedule.map((row, index) => (
              <View key={row.key} accessible accessibilityLabel={`${row.title}. ${row.detail}`} style={[styles.scheduleRow, index > 0 && styles.summaryDivider]}>
                <Text style={styles.scheduleTitle} numberOfLines={3}>{row.title}</Text>
                <Text style={styles.muted}>{row.detail}</Text>
              </View>
            ))}
            <ELearningButton label="Edit release times" variant="secondary" onPress={onEditCurriculum} />
          </>
        )}
      </View>
      <View style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>Course summary</Text>
        {summary.map((row, index) => (
          <View key={row.label} style={[styles.summaryRow, index > 0 && styles.summaryDivider]}>
            <Text style={styles.summaryLabel}>{row.label}</Text>
            <Text style={styles.summaryValue} numberOfLines={3}>{row.value}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  wrapper: { gap: 16 },
  card: { padding: 16, gap: 10, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  cardReady: { borderWidth: 1, borderColor: ELEARNING_ACTION_GREEN },
  heading: { color: colors.text, fontSize: 17, fontWeight: '800' },
  muted: { color: colors.mutedText, fontSize: 13, lineHeight: 18, marginTop: -4 },
  summaryRow: { flexDirection: 'row', gap: 12, paddingTop: 2 },
  scheduleRow: { gap: 2, paddingTop: 2 },
  scheduleTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  summaryDivider: { paddingTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  summaryLabel: { width: 84, color: colors.mutedText, fontSize: 14 },
  summaryValue: { flex: 1, minWidth: 0, color: colors.text, fontSize: 14, fontWeight: '700', textAlign: 'right' },
  checkRow: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkCircle: { width: 22, height: 22, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  checkCircleDone: { backgroundColor: ELEARNING_ACTION_GREEN },
  checkCircleMissing: { backgroundColor: colors.destructiveSurface },
  checkLabel: { flex: 1, color: colors.text, fontSize: 14, lineHeight: 20 },
  checkLabelMissing: { fontWeight: '700' },
});
