import { useState, type ReactNode } from 'react';
import { Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Lock, Shuffle } from 'lucide-react-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import DateTimeField from '@/components/ui/DateTimeField';
import { PollSettingsService, pollSettingsService } from '@/lib/services/PollSettingsService';
import type { PollDurationUnit, PollSettingsDraft } from '@/lib/types/polls';

type PollSettingsFormProps = {
  value: PollSettingsDraft;
  onChange: (value: PollSettingsDraft) => void;
  /** Off for consultations, where each question decides. */
  showMultipleChoice?: boolean;
};

type ChipProps = { label: string; selected: boolean; onPress: () => void; accessibilityHint?: string };

function Chip({ label, selected, onPress, accessibilityHint }: ChipProps) {
  const { colors } = useAppTheme();
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityHint={accessibilityHint}
      style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: selected ? colors.accent : colors.border, backgroundColor: selected ? colors.successSurface : colors.surface }}
    >
      <Text style={{ color: selected ? colors.accentText : colors.secondaryText, fontWeight: '800', fontSize: 12 }}>{label}</Text>
    </TouchableOpacity>
  );
}

/**
 * The app's poll settings (same choices as the website's PollSettingsEditor): when the poll opens, how long it runs,
 * when results are released, anonymity and multiple choice. Used by the feed post composer and Community poll creator.
 */
export default function PollSettingsForm({ value, onChange, showMultipleChoice = true }: PollSettingsFormProps) {
  const { colors } = useAppTheme();
  const set = (patch: Partial<PollSettingsDraft>) => onChange({ ...value, ...patch });
  const label = { color: colors.secondaryText, fontWeight: '800' as const, marginBottom: 7 };
  // What was typed for a custom time. It counts only while the settings still hold it: a template or draft replaces it.
  const [typed, setTyped] = useState<{ amount: string; unit: PollDurationUnit; hours: number } | null>(null);
  const typedNow = typed && typed.hours === value.durationHours ? typed : null;
  const custom = typedNow ?? (pollSettingsService.isPresetDuration(value.durationHours) ? null : pollSettingsService.splitDuration(value.durationHours));
  const applyCustom = (amount: string, unit: PollDurationUnit) => {
    const hours = pollSettingsService.durationFrom(amount, unit);
    setTyped({ amount, unit, hours });
    set({ durationHours: hours });
  };
  const startCustom = () => {
    if (custom) return;
    const current = pollSettingsService.splitDuration(value.durationHours);
    applyCustom(current.amount, current.unit);
  };
  const durationProblem = custom ? pollSettingsService.validate({ ...value, opensAt: null }) : null;
  const policy = PollSettingsService.RESULT_POLICIES.find((item) => item.value === value.resultsVisibility);

  return (
    <View style={{ gap: 16 }}>
      <View>
        <Text style={label}>Opens</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: value.opensAt ? 10 : 0 }} accessibilityRole="radiogroup">
          <Chip label="Immediately" selected={!value.opensAt} onPress={() => set({ opensAt: null })} />
          <Chip label="Schedule" selected={Boolean(value.opensAt)} onPress={() => set({ opensAt: value.opensAt ?? new Date(Date.now() + 60 * 60 * 1000) })} />
        </View>
        {value.opensAt ? (
          <DateTimeField label="Opening time" value={value.opensAt} mode="datetime" placeholder="Choose when voting starts" minimumDate={new Date()}
            maximumDate={new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)} onChange={(date) => set({ opensAt: date })} />
        ) : null}
      </View>
      <View>
        <Text style={label}>Runs for</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup">
          {PollSettingsService.DURATIONS.map((choice) => (
            <Chip key={choice.hours} label={choice.label} selected={!custom && value.durationHours === choice.hours} onPress={() => { setTyped(null); set({ durationHours: choice.hours }); }} />
          ))}
          <Chip label="Custom" selected={Boolean(custom)} accessibilityHint="Choose a number of minutes, hours or days" onPress={startCustom} />
        </View>
        {custom ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 10 }}>
            <TextInput value={custom.amount} onChangeText={(amount) => applyCustom(amount, custom.unit)} keyboardType="decimal-pad" maxLength={6}
              placeholder="1" placeholderTextColor={colors.mutedText} accessibilityLabel="Custom running time"
              style={{ width: 84, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text }} />
            <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="radiogroup">
              {PollSettingsService.DURATION_UNITS.map((unit) => <Chip key={unit.value} label={unit.label} selected={custom.unit === unit.value} onPress={() => applyCustom(custom.amount, unit.value)} />)}
            </View>
          </View>
        ) : null}
        {durationProblem ? <Text accessibilityRole="alert" style={{ marginTop: 6, color: colors.destructiveText, fontSize: 12 }}>{durationProblem}</Text> : null}
      </View>
      <View>
        <Text style={label}>Show results</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} accessibilityRole="radiogroup">
          {PollSettingsService.RESULT_POLICIES.map((item) => (
            <Chip key={item.value} label={item.label} accessibilityHint={item.description} selected={value.resultsVisibility === item.value} onPress={() => set({ resultsVisibility: item.value })} />
          ))}
        </View>
        {policy ? <Text style={{ marginTop: 6, color: colors.mutedText, fontSize: 12 }}>{policy.description}</Text> : null}
      </View>
      <ToggleRow icon={<Lock size={18} color={colors.accent} />} title="Anonymous" detail="You see totals only, never who chose what. Can't be changed later." value={value.anonymous} onChange={(anonymous) => set({ anonymous })} />
      {showMultipleChoice ? (
        <ToggleRow icon={<Shuffle size={18} color={colors.accent} />} title="Multiple choice" detail="People can choose more than one answer." value={value.allowMultiple} onChange={(allowMultiple) => set({ allowMultiple })} />
      ) : null}
    </View>
  );
}

type ToggleRowProps = { icon: ReactNode; title: string; detail: string; value: boolean; onChange: (value: boolean) => void };

function ToggleRow({ icon, title, detail, value, onChange }: ToggleRowProps) {
  const { colors } = useAppTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', padding: 13, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
      {icon}
      <View style={{ flex: 1, marginHorizontal: 9 }}>
        <Text style={{ color: colors.text, fontWeight: '800' }}>{title}</Text>
        <Text style={{ color: colors.mutedText, fontSize: 11, marginTop: 2 }}>{detail}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} accessibilityLabel={title} />
    </View>
  );
}
