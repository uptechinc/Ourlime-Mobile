import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import CustomModal from '@/components/ui/CustomModal';
import { SellerButton, SellerField } from '@/components/ehub/EHubSellerFormParts';
import { useAppTheme, type AppThemeColors } from '@/lib/contexts/ThemeContext';
import { getEHubQuoteErrorMessage } from '@/lib/hooks/ehub/useEHubQuotes';
import { eHubQuoteClientService } from '@/lib/services/EHubQuoteClientService';
import type { EHubAppointmentEventInput, EHubQuoteDetail } from '@/lib/types/ehubQuotes';
import { readEHubEventId } from '@/lib/utils/ehubEventLink';

type Props = { quote: EHubQuoteDetail; onChanged: () => void };

/**
 * The website's Ourlime Events panel for an appointment: add the upcoming confirmed booking to the caller's events as
 * a private draft, or link an event they organise. Each participant keeps their own link.
 */
export default function EHubAppointmentEventLink({ quote, onChanged }: Props) {
  const router = useRouter();
  const { colors } = useAppTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attaching, setAttaching] = useState(false);
  const [eventInput, setEventInput] = useState('');
  const [confirmRemove, setConfirmRemove] = useState(false);
  const link = quote.appointmentEvent;
  const confirmed = quote.appointment?.confirmed;
  const upcoming = Boolean(confirmed && confirmed.startsAt > Date.now() && !quote.appointment?.cancelled);
  if (!link && !upcoming) return null;

  const run = async (input: EHubAppointmentEventInput): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await eHubQuoteClientService.linkAppointmentEvent(input);
      setAttaching(false);
      setEventInput('');
      onChanged();
    } catch (failure: unknown) {
      setError(getEHubQuoteErrorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.panel}>
      <Text accessibilityRole="header" style={styles.strong}>Ourlime Events</Text>
      {link ? <>
        <Text style={styles.body}>{link.stale ? 'Your linked event was made for an earlier time. Update the event, or link it again.' : 'This appointment is linked to one of your events.'}</Text>
        <View style={styles.actions}>
          <SellerButton label="Open event" variant="secondary" onPress={() => router.push(`/events/${encodeURIComponent(link.eventId)}` as Href)} />
          {link.stale && upcoming ? <SellerButton label="Create a new draft event" variant="secondary" disabled={busy} onPress={() => void run({ action: 'link_appointment_event', quoteId: quote.id, mode: 'create' })} /> : null}
          <SellerButton label="Remove link" variant="secondary" disabled={busy} onPress={() => setConfirmRemove(true)} />
        </View>
      </> : <>
        <Text style={styles.body}>Add it to your events as a private draft at the booked time, or link an event you already organise. Only you see your link.</Text>
        <View style={styles.actions}>
          <SellerButton label="Create draft event" variant="secondary" isLoading={busy && !attaching} disabled={busy} onPress={() => void run({ action: 'link_appointment_event', quoteId: quote.id, mode: 'create' })} />
          {!attaching ? <SellerButton label="Link an existing event" variant="secondary" disabled={busy} onPress={() => setAttaching(true)} /> : null}
        </View>
        {attaching ? <View style={styles.form}>
          <SellerField label="Event link or ID">
            <TextInput value={eventInput} onChangeText={setEventInput} editable={!busy} autoCapitalize="none" autoCorrect={false} maxLength={300}
              placeholder="https://ourlime.com/events/…" placeholderTextColor={colors.mutedText} accessibilityLabel="Event link or ID" style={styles.input} />
          </SellerField>
          <View style={styles.actions}>
            <SellerButton label="Link event" disabled={busy || !readEHubEventId(eventInput)} isLoading={busy}
              onPress={() => void run({ action: 'link_appointment_event', quoteId: quote.id, mode: 'attach', eventId: readEHubEventId(eventInput) })} />
            <SellerButton label="Cancel" variant="secondary" disabled={busy} onPress={() => setAttaching(false)} />
          </View>
        </View> : null}
      </>}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
      <CustomModal visible={confirmRemove} type="warning" title="Remove the event link?" message="The event stays in Events. Only the link to this appointment is removed."
        confirmText="Remove link" cancelText="Keep link" isLoading={busy} onCancel={() => setConfirmRemove(false)} onClose={() => { if (!busy) setConfirmRemove(false); }}
        onConfirm={() => { setConfirmRemove(false); void run({ action: 'link_appointment_event', quoteId: quote.id, mode: 'remove' }); }} />
    </View>
  );
}

const createStyles = (colors: AppThemeColors) => StyleSheet.create({
  panel: { padding: 10, gap: 8, borderRadius: 12, backgroundColor: colors.control },
  strong: { color: colors.text, fontSize: 14, fontWeight: '700' },
  body: { color: colors.secondaryText, fontSize: 14, lineHeight: 19 },
  error: { color: colors.destructiveText, fontSize: 14, lineHeight: 19 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  form: { gap: 8 },
  input: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 11, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.input, color: colors.text, fontSize: 15 },
});
