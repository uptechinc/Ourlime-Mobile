import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Picker } from '@react-native-picker/picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import CustomModal from '@/components/ui/CustomModal';
import EHubAppointmentResolution from '@/components/ehub/quotes/EHubAppointmentResolution';
import EHubAppointmentEventLink from '@/components/ehub/quotes/EHubAppointmentEventLink';
import { EHUB_DEFAULT_TIME_ZONE, getEHubTimeZoneLabel } from '@/lib/utils/ehubTimeZone';
import DateTimeField from '@/components/ui/DateTimeField';
import { SellerButton, SellerField } from '@/components/ehub/EHubSellerFormParts';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { EHUB_APPOINTMENT_TIMES, formatEHubAppointment, formatEHubHour, formatProviderHours, fitsProviderAvailability, proposedTimeFits, localCalendarDay } from '@/lib/utils/eHubAppointmentDisplay';
import type { EHubQuoteCommand } from '@/lib/hooks/ehub/useEHubQuotes';
import { buildAppointmentCalendar } from '@/lib/utils/eHubAppointmentCalendar';
import { EHUB_APPOINTMENT_DURATIONS, type EHubAppointmentDecision, type EHubAppointmentOutcome, type EHubAppointmentDuration, type EHubQuoteDetail } from '@/lib/types/ehubQuotes';

type EHubQuoteAppointmentProps = { quote: EHubQuoteDetail; isBusy: boolean; onSubmit: (command: EHubQuoteCommand) => Promise<void>; onChanged?: () => void };

export default function EHubQuoteAppointment({ quote, isBusy, onSubmit, onChanged }: EHubQuoteAppointmentProps) {
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState<Date | null>(null);
  const [time, setTime] = useState('09:00');
  const [duration, setDuration] = useState<EHubAppointmentDuration>(30);
  const [cancel, setCancel] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const { revision = 0, confirmed, proposal, cancelled } = quote.appointment ?? {};
  // Days, times and hours are the provider's local time (Trinidad and Tobago unless they chose another zone).
  const timeZone = quote.providerTimeZone ?? EHUB_DEFAULT_TIME_ZONE;
  const zoneLabel = timeZone === EHUB_DEFAULT_TIME_ZONE ? 'Trinidad and Tobago' : getEHubTimeZoneLabel(timeZone);
  const now = Date.now();
  const activeBooking = confirmed && confirmed.startsAt > now;
  const canRecordOutcome = Boolean(confirmed && !cancelled && confirmed.startsAt + confirmed.duration * 60_000 <= now);
  const recordedOutcome = quote.yourAppointmentOutcome?.outcome ?? null;
  const outcomesFrozen = Boolean(quote.appointmentResolution);
  const expiredProposal = proposal && proposal.startsAt <= now;
  const canPropose = !confirmed || activeBooking;
  const proposalFits = proposal ? proposedTimeFits(proposal, quote.providerHours, quote.providerClosedDates, quote.providerDateHours, timeZone) : false;
  const fitsHours = Boolean(date && fitsProviderAvailability(localCalendarDay(date), time, duration, quote.providerHours, quote.providerClosedDates, quote.providerDateHours));
  const recordOutcome = (outcome: EHubAppointmentOutcome | null) => onSubmit({
    action: 'record_appointment_outcome', quoteId: quote.id, expectedAppointmentRevision: revision,
    expectedOutcomeRevision: quote.yourAppointmentOutcome?.revision ?? 0, outcome,
  });
  const decide = (decision: EHubAppointmentDecision) => onSubmit({ action: 'decide_appointment', quoteId: quote.id, expectedRevision: revision, decision });

  async function handleExportCalendar() {
    const cache = FileSystem.cacheDirectory;
    if (!confirmed || !quote.calendarUid || exporting) return;
    setExporting(true);
    setExportError('');
    let path = '';
    try {
      if (!cache || !await Sharing.isAvailableAsync()) throw new Error('Calendar sharing is unavailable on this device.');
      path = `${cache}ehub-appointment-${confirmed.startsAt}.ics`;
      await FileSystem.writeAsStringAsync(path, buildAppointmentCalendar(confirmed, quote.calendarUid, revision), { encoding: FileSystem.EncodingType.UTF8 });
      await Sharing.shareAsync(path, { mimeType: 'text/calendar', dialogTitle: 'Share calendar event', UTI: 'com.apple.ical.ics' });
    } catch (cause: unknown) {
      setExportError(cause instanceof Error ? cause.message : 'The calendar event could not be shared.');
    } finally {
      if (path) await FileSystem.deleteAsync(path, { idempotent: true }).catch(() => undefined);
      setExporting(false);
    }
  }

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.heading}>Service appointment</Text>
      {quote.providerHours ? <Text style={styles.body}>{quote.providerHours.length ? `Provider hours (${zoneLabel} time)\n${formatProviderHours(quote.providerHours).join('\n')}` : quote.providerDateHours?.length ? 'Appointments are available only during the special hours below.' : 'The provider has paused new appointments.'}</Text> : null}
      {quote.providerDateHours?.length ? <Text style={styles.body}>{'Special appointment hours\n'}{quote.providerDateHours.map(({ date, start, end }) => `${date} · ${formatEHubHour(start)}–${formatEHubHour(end)}`).join('\n')}</Text> : null}
      {quote.providerClosedDates?.length ? <Text style={styles.body}>Closed dates · {quote.providerClosedDates.join(', ')}</Text> : null}
      {confirmed ? <Text style={styles.strong}>{activeBooking ? 'Confirmed' : 'Started at'} · {formatEHubAppointment(confirmed.startsAt, confirmed.duration, timeZone)}</Text> : null}
      {cancelled ? <Text style={styles.body}>Appointment cancelled.</Text> : null}
      {canRecordOutcome ? (
        <View style={styles.proposal}>
          <Text accessibilityRole="header" style={styles.strong}>Appointment outcome</Text>
          <Text style={styles.body}>Each person records their own outcome. Both see completion once they confirm it.</Text>
          {quote.appointmentCompleted ? <Text accessibilityLiveRegion="polite" style={styles.strong}>Both participants confirmed completion.</Text> : null}
          {recordedOutcome ? <Text accessibilityLiveRegion="polite" style={styles.body}>Your outcome · {recordedOutcome === 'completed' ? 'Completed' : 'Missed'}</Text> : null}
          <View style={styles.actions}>
            <SellerButton label="Mark completed" variant="secondary" disabled={isBusy || outcomesFrozen || recordedOutcome === 'completed'} onPress={() => void recordOutcome('completed')} />
            <SellerButton label="Mark missed" variant="secondary" disabled={isBusy || outcomesFrozen || recordedOutcome === 'missed'} onPress={() => void recordOutcome('missed')} />
            {recordedOutcome && !outcomesFrozen ? <SellerButton label="Clear my outcome" variant="secondary" disabled={isBusy} onPress={() => void recordOutcome(null)} /> : null}
          </View>
          <EHubAppointmentResolution quote={quote} isBusy={isBusy} onSubmit={onSubmit} />
        </View>
      ) : null}
      {proposal ? (
        <View style={styles.proposal}>
          <Text style={styles.strong}>{expiredProposal ? 'Proposal expired' : proposal.by === quote.role ? 'You proposed' : 'New time proposed'} · {formatEHubAppointment(proposal.startsAt, proposal.duration, timeZone)}</Text>
          {!expiredProposal && !proposalFits ? <Text style={styles.body}>The provider’s availability changed. Suggest a different time.</Text> : null}
          {activeBooking ? <Text style={styles.body}>The confirmed time stays in place until a new time is confirmed.</Text> : null}
          <View style={styles.actions}>
            {!expiredProposal && canPropose && proposalFits && proposal.by !== quote.role ? <SellerButton label="Confirm this time" disabled={isBusy} onPress={() => void decide('confirm')} /> : null}
            <SellerButton label={proposal.by === quote.role ? 'Withdraw proposed time' : 'Dismiss proposed time'} variant="secondary" disabled={isBusy} onPress={() => void decide('dismiss_proposal')} />
          </View>
        </View>
      ) : null}
      {!confirmed && !proposal && !cancelled ? <Text style={styles.body}>Suggest a time for both participants to confirm.</Text> : null}
      <View style={styles.actions}>
        {canPropose && !editing ? <SellerButton label={confirmed || proposal ? 'Suggest a different time' : 'Suggest a time'} variant="secondary" disabled={isBusy} onPress={() => setEditing(true)} /> : null}
        {activeBooking ? <SellerButton label="Cancel appointment" variant="secondary" disabled={isBusy} onPress={() => setCancel(true)} /> : null}
        {activeBooking && quote.calendarUid ? <SellerButton label="Share calendar event" variant="secondary" isLoading={exporting} onPress={() => void handleExportCalendar()} /> : null}
      </View>
      {activeBooking ? <Text style={styles.body}>If the appointment changes, update any copy in your calendar.</Text> : null}
      {exportError ? <Text accessibilityRole="alert" style={styles.body}>{exportError}</Text> : null}
      {onChanged ? <EHubAppointmentEventLink quote={quote} onChanged={onChanged} /> : null}
      {canPropose && editing ? (
        <View style={styles.form}>
          <Text style={styles.body}>Use {zoneLabel} time, the provider’s time zone. We’ll check availability when you send the proposal. The other participant must confirm to book it.</Text>
          <DateTimeField label="Appointment date" mode="date" placeholder="Choose a date" value={date} onChange={setDate} required />
          <SellerField label="Start time" required>
            <View style={styles.picker}>
              <Picker accessibilityLabel="Start time" enabled={!isBusy} selectedValue={time} onValueChange={setTime} style={styles.pickerText} dropdownIconColor={colors.text}>
                {EHUB_APPOINTMENT_TIMES.map((value) => <Picker.Item key={value} label={value} value={value} color={colors.text} />)}
              </Picker>
            </View>
          </SellerField>
          <SellerField label="Duration" required>
            <View style={styles.picker}>
              <Picker accessibilityLabel="Duration" enabled={!isBusy} selectedValue={duration} onValueChange={setDuration} style={styles.pickerText} dropdownIconColor={colors.text}>
                {EHUB_APPOINTMENT_DURATIONS.map((value) => <Picker.Item key={value} label={`${value} minutes`} value={value} color={colors.text} />)}
              </Picker>
            </View>
          </SellerField>
          {date && !fitsHours ? <Text accessibilityLiveRegion="polite" style={styles.body}>Choose a time when the provider is available for the full appointment.</Text> : null}
          <View style={styles.actions}>
            <SellerButton label="Send proposed time" disabled={!date || isBusy || !fitsHours} onPress={() => {
              if (date) void onSubmit({ action: 'propose_appointment', quoteId: quote.id, expectedRevision: revision, day: localCalendarDay(date), time, duration });
            }} />
            <SellerButton label="Close form" variant="secondary" disabled={isBusy} onPress={() => setEditing(false)} />
          </View>
        </View>
      ) : null}
      <CustomModal visible={cancel} type="warning" title="Cancel this appointment?"
        message="This releases the time for both participants. The accepted quote stays available."
        confirmText="Cancel appointment" cancelText="Keep appointment" onClose={() => setCancel(false)}
        onConfirm={() => { setCancel(false); void decide('cancel_booking'); }} />
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  card: { gap: 12, borderRadius: 16, padding: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  heading: { color: colors.text, fontSize: 16, fontWeight: '800' },
  strong: { color: colors.text, fontSize: 14, fontWeight: '700' },
  body: { color: colors.secondaryText, fontSize: 14, lineHeight: 19 },
  proposal: { padding: 10, gap: 8, borderRadius: 12, backgroundColor: colors.control },
  form: { gap: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  picker: { borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input },
  pickerText: { color: colors.text },
});
