import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import ScheduleSheet from '@/components/eLearning/schedule/ScheduleSheet';
import { ELearningButton } from '@/components/eLearning/ELearningParts';
import { FieldMessage } from '@/components/eLearning/instructor/InstructorForm';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { useSessionAttendance } from '@/lib/hooks/useSessionAttendance';
import { ATTENDANCE_OPTIONS } from '@/lib/types/sessionAttendance';
import type { CourseSession } from '@/lib/types/course';

type SessionAttendanceSheetProps = { session: CourseSession; onClose: () => void };

export default function SessionAttendanceSheet({ session, onClose }: SessionAttendanceSheetProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const attendance = useSessionAttendance(session.id);
  const cancelled = session.status === 'cancelled';
  return (
    <ScheduleSheet visible title="Class attendance" description={`${session.title} · ${session.cohortName || 'Whole course'}`} onClose={() => { if (!attendance.saving) onClose(); }}>
      <Text style={styles.muted}>Only staff for this session can see these records.{cancelled ? ' This session is cancelled.' : ''}</Text>
      <View style={styles.controls}>
        <Text style={styles.name}>Include former learners</Text>
        <Switch accessibilityLabel="Include former learners" value={attendance.includeFormer} onValueChange={attendance.toggleFormer} disabled={attendance.loading || attendance.saving !== null} />
      </View>
      {attendance.loading ? <ActivityIndicator accessibilityLabel="Loading attendance" color={colors.accent} /> : null}
      {attendance.error ? (
        <View style={styles.controls}>
          <FieldMessage error={attendance.error} />
          <ELearningButton variant="secondary" label="Reload attendance" onPress={attendance.refresh} />
        </View>
      ) : null}
      {!attendance.loading && !attendance.error ? (
        <>
          <TextInput
            accessibilityLabel="Find a learner"
            value={attendance.search}
            onChangeText={attendance.setSearch}
            placeholder="Find a learner"
            placeholderTextColor={colors.mutedText}
            maxLength={120}
            style={styles.search}
          />
          {attendance.learners.length === 0 ? <Text style={styles.muted}>No learners found.</Text> : attendance.learners.map((learner) => (
            <View key={learner.userId} style={styles.learner}>
              <Text style={styles.name}>{learner.displayName}</Text>
              {learner.former ? <Text style={styles.muted}>Former learner</Text> : null}
              {cancelled || learner.former ? <Text style={styles.muted}>{ATTENDANCE_OPTIONS.find((option) => option.value === learner.status)?.label}</Text> : (
                <View style={styles.controls} accessibilityRole="radiogroup" accessibilityLabel={`Attendance for ${learner.displayName}`}>
                  {ATTENDANCE_OPTIONS.map(({ value, label }) => {
                    const selected = learner.status === value;
                    const disabled = attendance.saving !== null;
                    return (
                      <Pressable
                        key={value}
                        accessibilityRole="radio"
                        accessibilityLabel={`${label} for ${learner.displayName}`}
                        accessibilityState={{ checked: selected, disabled }}
                        disabled={disabled}
                        style={[styles.option, selected && styles.selected, disabled && styles.disabled]}
                        onPress={() => void attendance.mark(learner, value)}
                      >
                        <Text style={[styles.optionText, selected && styles.accentText]}>{label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          ))}
          {attendance.saving ? <Text accessibilityLiveRegion="polite" style={styles.muted}>Saving attendance…</Text> : null}
          {attendance.hasMore ? <ELearningButton variant="secondary" label="Show more learners" onPress={attendance.showMore} /> : null}
          {attendance.historyTruncated ? <Text style={styles.muted}>Former learners are shown from the 100 most recently recorded marks.</Text> : null}
          {attendance.truncated ? <Text style={styles.muted}>Only the first 300 eligible roster entries can be loaded here.</Text> : null}
        </>
      ) : null}
    </ScheduleSheet>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  muted: { color: colors.mutedText, fontSize: 13, lineHeight: 18 },
  search: { minHeight: 44, borderRadius: 12, borderColor: colors.border, borderWidth: 1, paddingHorizontal: 12, color: colors.text },
  learner: { paddingVertical: 8, gap: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  name: { color: colors.text, fontSize: 14, fontWeight: '700' },
  controls: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  option: { minHeight: 44, paddingHorizontal: 10, borderRadius: 12, borderColor: colors.border, borderWidth: 1, justifyContent: 'center' },
  selected: { borderColor: colors.accent, backgroundColor: colors.control },
  disabled: { opacity: 0.6 },
  optionText: { color: colors.text, fontSize: 13 },
  accentText: { color: colors.accentText, fontWeight: '700' },
});
