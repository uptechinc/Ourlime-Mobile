import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import CustomModal from '@/components/ui/CustomModal';
import { SellerButton, SellerTextField } from '@/components/ehub/EHubSellerFormParts';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { EHUB_RESOLUTION_OUTCOME_LABELS } from '@/lib/utils/eHubAppointmentDisplay';
import { formatQuoteDate, type EHubQuoteCommand } from '@/lib/hooks/ehub/useEHubQuotes';
import { APPOINTMENT_RESOLUTION_STATEMENT_MAX, type EHubQuoteDetail } from '@/lib/types/ehubQuotes';

type EHubAppointmentResolutionProps = { quote: EHubQuoteDetail; isBusy: boolean; onSubmit: (command: EHubQuoteCommand) => Promise<void> };

const NO_CONSEQUENCE = 'The decision is recorded privately for the two of you. It does not move money, apply a penalty or change either account.';

/**
 * Missed-appointment resolution for one participant (EHUB_MISSED_APPOINTMENT_RESOLUTION). The server sends these
 * fields only while the flag is on, so nothing renders otherwise. Same behaviour as the website.
 */
export default function EHubAppointmentResolution({ quote, isBusy, onSubmit }: EHubAppointmentResolutionProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [statement, setStatement] = useState('');
  const [writing, setWriting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const resolution = quote.appointmentResolution;
  const deadline = quote.appointmentResolutionDeadline;
  const revision = quote.appointment?.revision ?? 0;
  if (!resolution && !deadline) return null;

  const send = () => {
    const text = statement.trim();
    if (!text) return;
    void onSubmit(resolution
      ? { action: 'add_appointment_resolution_statement', quoteId: quote.id, statement: text }
      : { action: 'open_appointment_resolution', quoteId: quote.id, expectedAppointmentRevision: revision, statement: text });
  };
  const form = <View style={styles.group}>
    <SellerTextField label={resolution ? 'Your statement (you can add one)' : 'What happened? (shared only with administrators)'} required multiline
      value={statement} onChangeText={setStatement} maxLength={APPOINTMENT_RESOLUTION_STATEMENT_MAX}
      hint={`Keep it factual. Leave out phone numbers, addresses and payment details. ${statement.length}/${APPOINTMENT_RESOLUTION_STATEMENT_MAX}`} />
    <View style={styles.actions}>
      <SellerButton label={resolution ? 'Add statement' : 'Ask an administrator'} disabled={isBusy || !statement.trim()} onPress={() => setConfirming(true)} />
      {!resolution ? <SellerButton label="Cancel" variant="secondary" disabled={isBusy} onPress={() => setWriting(false)} /> : null}
    </View>
  </View>;

  return <View style={styles.group} accessibilityLabel="Appointment resolution">
    <Text accessibilityRole="header" style={styles.strong}>Appointment resolution</Text>
    {resolution?.status === 'resolved' ? <>
      <Text accessibilityLiveRegion="polite" style={styles.strong}>Decision · {resolution.outcome ? EHUB_RESOLUTION_OUTCOME_LABELS[resolution.outcome] : 'Recorded'}{resolution.decidedAt ? ` · ${formatQuoteDate(resolution.decidedAt)}` : ''}</Text>
      <Text style={styles.body}>An administrator reviewed both outcomes and statements. {NO_CONSEQUENCE}</Text>
    </> : resolution ? <>
      <Text accessibilityLiveRegion="polite" style={styles.strong}>Under review since {formatQuoteDate(resolution.openedAt)}</Text>
      <Text style={styles.body}>{resolution.openedByYou ? 'You asked' : 'The other participant asked'} an administrator to decide what happened. Both outcomes are now fixed. {NO_CONSEQUENCE}</Text>
    </> : <Text style={styles.body}>Your outcomes are missed or do not match. Either of you can ask an administrator to decide, until {formatQuoteDate(deadline ?? 0)}. The other participant can add one statement. {NO_CONSEQUENCE}</Text>}
    {resolution?.yourStatement ? <View><Text style={styles.strong}>Your statement</Text><Text style={styles.body}>{resolution.yourStatement}</Text></View> : null}
    {resolution?.canAddStatement ? form : !resolution ? (writing ? form : <SellerButton label="Ask an administrator to decide" variant="secondary" disabled={isBusy} onPress={() => setWriting(true)} />) : null}
    <CustomModal visible={confirming} type="info" title={resolution ? 'Add your statement?' : 'Ask an administrator to decide?'}
      message={resolution ? 'You can add one statement. Administrators see it; the other participant does not.' : 'Both outcomes will be fixed while an administrator reviews them. Administrators see your statement; the other participant does not, and can add their own.'}
      confirmText={resolution ? 'Add statement' : 'Ask an administrator'} cancelText="Keep editing" isLoading={isBusy}
      onClose={() => setConfirming(false)} onConfirm={() => { setConfirming(false); send(); }} />
  </View>;
}

function createStyles(colors: AppThemeColors) {
  return StyleSheet.create({
    group: { gap: 10, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12 },
    strong: { color: colors.text, fontSize: 15, fontWeight: '700' },
    body: { color: colors.secondaryText, fontSize: 14, lineHeight: 21 },
    actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  });
}
