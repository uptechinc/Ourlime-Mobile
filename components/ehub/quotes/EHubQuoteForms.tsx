import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useState } from 'react';
import DateTimeField from '@/components/ui/DateTimeField';
import type { AppThemeColors } from '@/lib/contexts/ThemeContext';
import { QUOTE_RESPONSE_FIELDS } from '@/lib/hooks/ehub/useEHubQuotes';
import type { EHubQuoteResponseFields, EHubQuoteRevision } from '@/lib/types/ehubQuotes';

export type EHubQuoteStyles = ReturnType<typeof createQuoteStyles>;
type EHubQuoteButtonProps = { label: string; styles: EHubQuoteStyles; onPress: () => void; primary?: boolean; disabled?: boolean; selected?: boolean; accessibilityLabel?: string };
type EHubQuoteFieldProps = { label: string; value: string; maxLength: number; onChange: (value: string) => void; styles: EHubQuoteStyles; multiline?: boolean; money?: boolean };
type EHubQuoteResponseFormProps = { styles: EHubQuoteStyles; isBusy: boolean; latest?: EHubQuoteRevision; title?: string; onSend: (fields: EHubQuoteResponseFields) => void };

export function EHubQuoteButton({ label, styles, onPress, primary, disabled, selected, accessibilityLabel }: EHubQuoteButtonProps) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ disabled, selected }} disabled={disabled} onPress={onPress}
    style={[styles.button, primary && styles.primary, selected && styles.selected, disabled && styles.disabled]}>
    <Text style={[styles.buttonText, primary && styles.primaryText]}>{label}</Text>
  </Pressable>;
}

export function EHubQuoteField({ label, value, maxLength, onChange, styles, multiline, money }: EHubQuoteFieldProps) {
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} onChangeText={onChange} maxLength={maxLength} multiline={multiline}
      keyboardType={money ? 'decimal-pad' : 'default'} style={[styles.input, multiline && styles.multiline]} />
  </View>;
}

export function EHubQuoteResponseForm({ latest, styles, isBusy, title, onSend }: EHubQuoteResponseFormProps) {
  const [fields, setFields] = useState<Omit<EHubQuoteResponseFields, 'expiresOn'>>({
    scope: latest?.scope ?? '', amount: latest ? String(latest.amountMinor / 100) : '', pricing: latest?.pricing ?? 'fixed',
    schedule: latest?.schedule ?? '', inclusions: latest?.inclusions ?? '', exclusions: latest?.exclusions ?? '', terms: latest?.terms ?? '',
  });
  const [expiry, setExpiry] = useState<Date | null>(() => {
    if (!latest || latest.expiresAt <= Date.now()) return null;
    const [year, month, day] = new Date(latest.expiresAt - 4 * 3_600_000).toISOString().slice(0, 10).split('-').map(Number);
    return new Date(year, month - 1, day);
  });
  const handleSubmit = () => {
    if (!expiry) return;
    const expiresOn = [expiry.getFullYear(), expiry.getMonth() + 1, expiry.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
    onSend({ ...fields, expiresOn });
  };
  return <View style={styles.card}>
    <Text accessibilityRole="header" style={styles.heading}>{title ?? (latest ? 'Revise your quote' : 'Respond with a quote')}</Text>
    <Text style={styles.label}>Price type</Text>
    <View style={styles.row}>
      <EHubQuoteButton label="Fixed price" styles={styles} selected={fields.pricing === 'fixed'} onPress={() => setFields({ ...fields, pricing: 'fixed' })} />
      <EHubQuoteButton label="Estimate" styles={styles} selected={fields.pricing === 'estimate'} onPress={() => setFields({ ...fields, pricing: 'estimate' })} />
    </View>
    {QUOTE_RESPONSE_FIELDS.map((field) => <EHubQuoteField key={field.name} {...field} styles={styles} value={fields[field.name]} money={field.name === 'amount'}
      multiline={field.name === 'scope' || !field.required} onChange={(value) => setFields({ ...fields, [field.name]: value })} />)}
    <DateTimeField label="Expires on (Trinidad and Tobago time)" mode="date" required value={expiry} onChange={setExpiry} placeholder="Choose an expiry date" />
    <EHubQuoteButton label={isBusy ? 'Sending…' : latest ? 'Send revised quote' : 'Send quote'} styles={styles} primary
      disabled={isBusy || !expiry || !fields.scope.trim() || !fields.amount.trim() || !fields.schedule.trim()} onPress={handleSubmit} />
  </View>;
}

export function createQuoteStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.canvas },
    scroll: { alignItems: 'center', paddingTop: 12, paddingBottom: 36 },
    body: { gap: 14 },
    card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 16, gap: 12 },
    heading: { color: colors.text, fontSize: 19, fontWeight: '800' },
    text: { color: colors.text, fontSize: 15, lineHeight: 22 },
    secondary: { color: colors.secondaryText, fontSize: 14, lineHeight: 21 },
    label: { color: colors.text, fontSize: 14, fontWeight: '700' },
    field: { gap: 6 },
    row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    input: { backgroundColor: colors.input, color: colors.text, borderWidth: 1, borderColor: colors.border, borderRadius: 12, minHeight: 46, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
    multiline: { minHeight: 90, textAlignVertical: 'top' },
    button: { justifyContent: 'center', minHeight: 46, alignSelf: 'flex-start', borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10 },
    primary: { backgroundColor: colors.accent, borderColor: colors.accent },
    selected: { borderColor: colors.accent, backgroundColor: colors.successSurface },
    disabled: { opacity: 0.55 },
    buttonText: { color: colors.text, fontWeight: '700' },
    primaryText: { color: colors.onAccent },
  });
}
