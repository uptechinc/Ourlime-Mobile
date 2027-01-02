import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import MonthGrid from '@/components/projectManagement/work/pickers/MonthGrid';
import { ProjectButton, ProjectChip } from '@/components/projectManagement/ProjectUiParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { projectInsightRules } from '@/lib/services/ProjectInsightRules';
import { REPEAT_UNITS, projectRepeatRules, type RepeatDraft } from '@/lib/services/ProjectRepeatRules';
import type { RecurrenceEndMode, RecurrenceFrequency, RecurrenceRule } from '@/lib/types/project';

const FREQUENCIES: readonly RecurrenceFrequency[] = ['daily', 'weekly', 'monthly', 'yearly'];
const ENDS: readonly { value: RecurrenceEndMode; label: string }[] = [{ value: 'never', label: 'Never' }, { value: 'date', label: 'On a date' }, { value: 'count', label: 'After a number' }];

type CustomRepeatFormProps = { value: RecurrenceRule | null | undefined; onSave: (rule: RecurrenceRule) => void };

/** Any interval, and when the repeating ends. */
export default function CustomRepeatForm({ value, onSave }: CustomRepeatFormProps) {
  const { colors } = useAppTheme();
  const [draft, setDraft] = useState(() => projectRepeatRules.draftOf(value));
  const change = (fields: Partial<RepeatDraft>): void => setDraft((current) => ({ ...current, ...fields }));
  const result = projectRepeatRules.read(draft);
  const label = { color: colors.secondaryText, fontSize: 14, fontWeight: '700' as const };
  const input = [styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }];
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
      <View style={styles.row}>
        <Text style={label}>Every</Text>
        <TextInput value={draft.interval} onChangeText={(interval) => change({ interval })} keyboardType="number-pad" maxLength={3} selectTextOnFocus accessibilityLabel="Repeat every, number" style={input} />
      </View>
      <View style={styles.chips}>
        {FREQUENCIES.map((frequency) => <ProjectChip key={frequency} label={draft.interval.trim() === '1' ? REPEAT_UNITS[frequency].one : REPEAT_UNITS[frequency].many} isSelected={frequency === draft.frequency} onPress={() => change({ frequency })} />)}
      </View>
      <Text style={label}>Ends</Text>
      <View style={styles.chips}>
        {ENDS.map((end) => <ProjectChip key={end.value} label={end.label} accessibilityLabel={`Ends: ${end.label}`} isSelected={end.value === draft.endMode} onPress={() => change({ endMode: end.value })} />)}
      </View>
      {draft.endMode === 'count' ? (
        <View style={styles.row}>
          <TextInput value={draft.endCount} onChangeText={(endCount) => change({ endCount })} keyboardType="number-pad" maxLength={5} selectTextOnFocus accessibilityLabel="Number of times" style={input} />
          <Text style={label}>{draft.endCount.trim() === '1' ? 'time' : 'times'}</Text>
        </View>
      ) : null}
      {draft.endMode === 'date' ? <MonthGrid value={draft.endDate} minimum={projectInsightRules.today()} onSelect={(endDate) => change({ endDate })} /> : null}
      <Text accessibilityLiveRegion="polite" style={{ color: 'problem' in result ? colors.destructiveText : colors.mutedText, fontSize: 14 }}>{'problem' in result ? result.problem : projectRepeatRules.label(result.rule)}</Text>
      <ProjectButton label="Set repeat" isDisabled={'problem' in result} onPress={() => { if ('rule' in result) onSave(result.rule); }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12, paddingHorizontal: 16, paddingBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  input: { width: 88, minHeight: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
});
