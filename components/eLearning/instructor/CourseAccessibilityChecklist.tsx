import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AlertTriangle, Check, CheckSquare, ChevronDown, ChevronUp, Square } from 'lucide-react-native';
import { ELearningButton, ELEARNING_ACTION_GREEN } from '@/components/eLearning/ELearningParts';
import { accessibilityAttentionCount, type AccessibilityCheck } from '@/lib/helpers/courseAccessibility';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';

type CourseAccessibilityChecklistProps = {
  checks: AccessibilityCheck[];
  /** Opens the curriculum step, where the automatic checks are fixed. */
  onEditCurriculum: () => void;
};

const RIPPLE = { color: 'rgba(15,23,42,0.12)' };
const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

/**
 * The website's "Review course accessibility" checklist (lib/helpers/courseAccessibility, identical on both): automatic
 * checks say what to fix and where, manual checks are ticked by the author. It advises and never blocks publishing.
 */
export default function CourseAccessibilityChecklist({ checks, onEditCurriculum }: CourseAccessibilityChecklistProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const attention = accessibilityAttentionCount(checks);
  const [expanded, setExpanded] = useState(attention > 0);
  const [confirmed, setConfirmed] = useState<ReadonlySet<string>>(new Set());
  const unconfirmed = checks.filter((check) => check.status === 'confirm' && !confirmed.has(check.id)).length;
  const summary = attention === 0 && unconfirmed === 0
    ? 'Everything on the checklist is done.'
    : `${[attention ? `${plural(attention, 'item')} to fix` : '', unconfirmed ? `${plural(unconfirmed, 'check')} to confirm` : ''].filter(Boolean).join(', ')}. Publishing is not blocked.`;
  const toggle = (id: string): void => {
    setConfirmed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  return (
    <View style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} accessibilityHint={summary} onPress={() => setExpanded(!expanded)} android_ripple={RIPPLE} style={styles.toggle}>
        <View style={styles.flex}>
          <Text accessibilityRole="header" style={styles.heading}>Review course accessibility</Text>
          <Text style={styles.muted}>{summary}</Text>
        </View>
        {expanded ? <ChevronUp size={20} color={colors.mutedText} /> : <ChevronDown size={20} color={colors.mutedText} />}
      </Pressable>
      {expanded ? checks.map((check) => {
        if (check.status === 'confirm') {
          const isConfirmed = confirmed.has(check.id);
          return (
            <Pressable key={check.id} accessibilityRole="checkbox" accessibilityState={{ checked: isConfirmed }} accessibilityLabel={`${check.label}. ${check.detail}`} onPress={() => toggle(check.id)} android_ripple={RIPPLE} style={styles.row}>
              {isConfirmed ? <CheckSquare size={22} color={ELEARNING_ACTION_GREEN} /> : <Square size={22} color={colors.mutedText} />}
              <View style={styles.flex}>
                <Text style={styles.label}>{check.label}</Text>
                <Text style={styles.detail}>{check.detail}</Text>
              </View>
            </Pressable>
          );
        }
        const needsWork = check.status === 'attention';
        const more = check.count - check.lessons.length;
        return (
          <View key={check.id} style={styles.row}>
            <View accessible accessibilityLabel={needsWork ? 'Needs attention' : 'Done'} style={[styles.circle, needsWork ? styles.circleAttention : styles.circleDone]}>
              {needsWork ? <AlertTriangle size={12} strokeWidth={3} color={colors.warningText} /> : <Check size={12} strokeWidth={3} color="#ffffff" />}
            </View>
            <View style={styles.flex}>
              <Text style={[styles.label, needsWork && { color: colors.warningText }]}>{check.label}</Text>
              <Text style={styles.detail}>{check.detail}</Text>
              {needsWork && check.lessons.length > 0 ? <Text style={styles.lessons}>{check.lessons.join(', ')}{more > 0 ? ` and ${more} more` : ''}</Text> : null}
              {needsWork && check.fixInCurriculum ? <ELearningButton label="Edit curriculum" variant="secondary" onPress={onEditCurriculum} style={styles.fix} /> : null}
            </View>
          </View>
        );
      }) : null}
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { padding: 16, gap: 12, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface },
  toggle: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, overflow: 'hidden' },
  flex: { flex: 1, minWidth: 0, gap: 2 },
  heading: { color: colors.text, fontSize: 17, fontWeight: '800' },
  muted: { color: colors.mutedText, fontSize: 13, lineHeight: 18 },
  row: { minHeight: 44, flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: 8, overflow: 'hidden' },
  circle: { width: 22, height: 22, marginTop: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 11 },
  circleDone: { backgroundColor: ELEARNING_ACTION_GREEN },
  circleAttention: { backgroundColor: colors.warningSurface },
  label: { color: colors.text, fontSize: 14, fontWeight: '700', lineHeight: 20 },
  detail: { color: colors.secondaryText, fontSize: 13, lineHeight: 19 },
  lessons: { color: colors.text, fontSize: 13, lineHeight: 19 },
  fix: { alignSelf: 'flex-start', marginTop: 6 },
});
