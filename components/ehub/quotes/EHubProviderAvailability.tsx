import { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { Picker } from '@react-native-picker/picker';
import { SellerButton, SellerField } from '@/components/ehub/EHubSellerFormParts';
import DateTimeField from '@/components/ui/DateTimeField';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useEHubAvailability } from '@/lib/hooks/ehub/useEHubAvailability';
import { EHUB_CLOSED_DATE_LIMIT, EHUB_DATE_HOURS_LIMIT, EHUB_MAX_APPOINTMENT_CAPACITY, EHUB_WEEKDAYS } from '@/lib/types/ehubQuotes';
import { EHUB_APPOINTMENT_TIMES, formatEHubHour, formatProviderHours, localCalendarDay } from '@/lib/utils/eHubAppointmentDisplay';
import { EHUB_APPOINTMENT_BUFFER_OPTIONS, EHUB_DEFAULT_TIME_ZONE, EHUB_PROVIDER_TIME_ZONES, getEHubTimeZoneLabel, readEHubBufferMinutes } from '@/lib/utils/ehubTimeZone';

const formatBuffer = (minutes: number): string => (minutes === 0 ? 'None' : minutes < 60 ? `${minutes} minutes` : minutes === 60 ? '1 hour' : `${minutes / 60} hours`);

export default function EHubProviderAvailability({ providerId }: { providerId: string }) {
  const { colors } = useAppTheme();
  const availability = useEHubAvailability(providerId);
  const { draft, busy, error, saved } = availability;
  const [weekday, setWeekday] = useState(1);
  const [date, setDate] = useState<Date | null>(null);
  const [editClosures, setEditClosures] = useState(false);
  const [editCustomHours, setEditCustomHours] = useState(false);
  const [customDate, setCustomDate] = useState<Date | null>(null);
  const [customStart, setCustomStart] = useState(18);
  const [customEnd, setCustomEnd] = useState(34);
  const window = draft?.hours.find((day) => day.weekday === weekday);
  const closedDates = draft?.closedDates ?? [];
  const dateKey = date ? localCalendarDay(date) : '';
  const customDateKey = customDate ? localCalendarDay(customDate) : '';
  const customHours = draft?.dateHours ?? [];
  const canSetCustomHours = Boolean(customDateKey && customStart < customEnd && (customHours.length < EHUB_DATE_HOURS_LIMIT || customHours.some((entry) => entry.date === customDateKey)));
  return (
    <View style={{ gap: 10, padding: 16, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
      <Text accessibilityRole="header" style={{ fontSize: 17, fontWeight: '800', color: colors.text }}>Appointment availability</Text>
      <Text style={{ color: colors.secondaryText }}>These weekly hours apply to your service storefronts in {getEHubTimeZoneLabel(draft?.timeZone)} time. Confirmed appointments keep their times.</Text>
      {error ? <View style={{ gap: 8 }}><Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{error}</Text>
        <SellerButton variant="secondary" label="Reload hours" onPress={availability.refresh} /></View> : null}
      {!draft && !error ? <Text accessibilityLiveRegion="polite" style={{ color: colors.secondaryText }}>Loading availability…</Text> : null}
      {draft ? <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ flex: 1, color: colors.text }}>Limit new appointments to these hours</Text>
          <Switch accessibilityLabel="Limit new appointments to these hours" disabled={busy} value={draft.enabled} onValueChange={availability.toggleEnabled} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ flex: 1, color: colors.text }}>Show enabled weekly hours on my service storefronts</Text>
          <Switch accessibilityLabel="Show enabled weekly hours on my service storefronts" disabled={busy} value={draft.publishWeeklyHours === true} onValueChange={availability.setPublishWeeklyHours} />
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ flex: 1, color: colors.text }}>Include my services in appointment date searches</Text>
          <Switch accessibilityLabel="Include my services in appointment date searches" disabled={busy}
            value={draft.allowDateDiscovery === true} onValueChange={availability.setAllowDateDiscovery} />
        </View>
        <Text style={{ color: colors.secondaryText }}>People can find your services on days with advertised hours. Bookings and remaining capacity stay private.</Text>
        <SellerField label="Appointments at the same time">
          <Picker accessibilityLabel="Appointments at the same time" enabled={!busy} selectedValue={draft.capacity ?? 1}
            onValueChange={availability.setCapacity} style={{ color: colors.text }} dropdownIconColor={colors.text}>
            {Array.from({ length: EHUB_MAX_APPOINTMENT_CAPACITY }, (_, index) => (
              <Picker.Item key={index + 1} label={String(index + 1)} value={index + 1} color={colors.text} />
            ))}
          </Picker>
        </SellerField>
        <Text style={{ color: colors.secondaryText }}>Set the number of appointments your team can handle at once across your service storefronts.</Text>
        <SellerField label="Time zone">
          <Picker accessibilityLabel="Time zone" enabled={!busy} selectedValue={draft.timeZone ?? EHUB_DEFAULT_TIME_ZONE} style={{ color: colors.text }} dropdownIconColor={colors.text}
            onValueChange={(timeZone: string) => availability.setBookingRules({ timeZone })}>
            {EHUB_PROVIDER_TIME_ZONES.some((zone) => zone.id === (draft.timeZone ?? EHUB_DEFAULT_TIME_ZONE)) ? null
              : <Picker.Item label={getEHubTimeZoneLabel(draft.timeZone)} value={draft.timeZone} color={colors.text} />}
            {EHUB_PROVIDER_TIME_ZONES.map((zone) => <Picker.Item key={zone.id} label={zone.label} value={zone.id} color={colors.text} />)}
          </Picker>
        </SellerField>
        <Text style={{ color: colors.secondaryText }}>Your hours, and the times clients pick, are read in this time zone.</Text>
        <SellerField label="Free time before each appointment">
          <Picker accessibilityLabel="Free time before each appointment" enabled={!busy} selectedValue={readEHubBufferMinutes(draft.bufferBeforeMinutes)} style={{ color: colors.text }} dropdownIconColor={colors.text}
            onValueChange={(bufferBeforeMinutes: number) => availability.setBookingRules({ bufferBeforeMinutes })}>
            {EHUB_APPOINTMENT_BUFFER_OPTIONS.map((minutes) => <Picker.Item key={minutes} label={formatBuffer(minutes)} value={minutes} color={colors.text} />)}
          </Picker>
        </SellerField>
        <SellerField label="Free time after each appointment">
          <Picker accessibilityLabel="Free time after each appointment" enabled={!busy} selectedValue={readEHubBufferMinutes(draft.bufferAfterMinutes)} style={{ color: colors.text }} dropdownIconColor={colors.text}
            onValueChange={(bufferAfterMinutes: number) => availability.setBookingRules({ bufferAfterMinutes })}>
            {EHUB_APPOINTMENT_BUFFER_OPTIONS.map((minutes) => <Picker.Item key={minutes} label={formatBuffer(minutes)} value={minutes} color={colors.text} />)}
          </Picker>
        </SellerField>
        <Text style={{ color: colors.secondaryText }}>Kept free on your calendar around each new booking for travel or set-up. Booked appointments keep the buffers they were confirmed with.</Text>
        <SellerField label="Day to edit">
          <Picker accessibilityLabel="Day to edit" enabled={!busy} selectedValue={weekday} onValueChange={setWeekday} style={{ color: colors.text }} dropdownIconColor={colors.text}>
            {EHUB_WEEKDAYS.map((label, index) => <Picker.Item key={label} label={label} value={index} color={colors.text} />)}
          </Picker>
        </SellerField>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ flex: 1, color: colors.text }}>{EHUB_WEEKDAYS[weekday]} available</Text>
          <Switch accessibilityLabel={`${EHUB_WEEKDAYS[weekday]} available`} disabled={busy} value={Boolean(window)}
            onValueChange={(checked) => availability.updateDay(weekday, checked ? { start: 18, end: 34 } : null)} />
        </View>
        {window ? <>
          <SellerField label="Opens at">
            <Picker accessibilityLabel="Opens at" enabled={!busy} selectedValue={window.start} style={{ color: colors.text }} dropdownIconColor={colors.text}
              onValueChange={(start) => availability.updateDay(weekday, { ...window, start })}>
              {EHUB_APPOINTMENT_TIMES.map((label, index) => <Picker.Item key={label} label={label} value={index} color={colors.text} />)}
            </Picker>
          </SellerField>
          <SellerField label="Closes at">
            <Picker accessibilityLabel="Closes at" enabled={!busy} selectedValue={window.end} style={{ color: colors.text }} dropdownIconColor={colors.text}
              onValueChange={(end) => availability.updateDay(weekday, { ...window, end })}>
              {EHUB_APPOINTMENT_TIMES.map((label, index) => <Picker.Item key={label} label={formatEHubHour(index + 1)} value={index + 1} color={colors.text} />)}
            </Picker>
          </SellerField>
        </> : null}
        <SellerButton label={editClosures ? 'Hide closed dates' : `Closed dates (${closedDates.length})`} variant="secondary" disabled={busy} onPress={() => setEditClosures(!editClosures)} />
        {editClosures ? <View style={{ gap: 8 }}>
          <Text style={{ color: colors.secondaryText }}>Close a specific date for new bookings, including when weekly limits are off.</Text>
          {closedDates.map((value) => <View key={value} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ color: colors.text }}>{value}</Text>
            <SellerButton compact variant="secondary" label={`Remove ${value}`} disabled={busy} onPress={() => availability.setDateClosed(value, false)} />
          </View>)}
          <DateTimeField label="Closure date" mode="date" value={date} onChange={setDate} placeholder="Choose a date" />
          <SellerButton variant="secondary" label="Add closure" disabled={busy || !dateKey || closedDates.includes(dateKey) || closedDates.length >= EHUB_CLOSED_DATE_LIMIT}
            onPress={() => { availability.setDateClosed(dateKey, true); setDate(null); }} />
          {closedDates.length >= EHUB_CLOSED_DATE_LIMIT ? <Text style={{ color: colors.secondaryText }}>Remove a closure before adding another.</Text> : null}
        </View> : null}
        <SellerButton label={editCustomHours ? 'Hide special hours' : `Special hours (${customHours.length})`} variant="secondary" disabled={busy} onPress={() => setEditCustomHours(!editCustomHours)} />
        {editCustomHours ? <View style={{ gap: 8 }}>
          <Text style={{ color: colors.secondaryText }}>Set different hours for one date, including a day that is usually closed.</Text>
          {customHours.map((entry) => <View key={entry.date} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ color: colors.text }}>{entry.date} · {formatEHubHour(entry.start)}–{formatEHubHour(entry.end)}</Text>
            <SellerButton compact variant="secondary" label={`Remove special hours for ${entry.date}`} disabled={busy} onPress={() => availability.setDateHours(entry.date, null)} />
          </View>)}
          <DateTimeField label="Special hours date" mode="date" value={customDate} onChange={setCustomDate} placeholder="Choose a date" />
          <SellerField label="Special opening time">
            <Picker accessibilityLabel="Special opening time" enabled={!busy} selectedValue={customStart} onValueChange={setCustomStart} style={{ color: colors.text }} dropdownIconColor={colors.text}>
              {EHUB_APPOINTMENT_TIMES.map((label, index) => <Picker.Item key={label} label={label} value={index} color={colors.text} />)}
            </Picker>
          </SellerField>
          <SellerField label="Special closing time">
            <Picker accessibilityLabel="Special closing time" enabled={!busy} selectedValue={customEnd} onValueChange={setCustomEnd} style={{ color: colors.text }} dropdownIconColor={colors.text}>
              {EHUB_APPOINTMENT_TIMES.map((label, index) => <Picker.Item key={label} label={formatEHubHour(index + 1)} value={index + 1} color={colors.text} />)}
            </Picker>
          </SellerField>
          {customStart >= customEnd ? <Text style={{ color: colors.destructiveText }}>Closing time must be after opening time.</Text> : null}
          {customHours.length >= EHUB_DATE_HOURS_LIMIT ? <Text style={{ color: colors.secondaryText }}>Remove special hours for a date before adding a new date.</Text> : null}
          {closedDates.includes(customDateKey) ? <Text style={{ color: colors.secondaryText }}>Setting special hours will reopen this date.</Text> : null}
          <SellerButton variant="secondary" label="Set special hours" disabled={busy || !canSetCustomHours}
            onPress={() => { availability.setDateHours(customDateKey, { start: customStart, end: customEnd }); setCustomDate(null); }} />
        </View> : null}
        {draft.enabled ? <Text style={{ color: colors.secondaryText }}>{draft.hours.length ? formatProviderHours([...draft.hours].sort((a, b) => a.weekday - b.weekday)).join('\n') : 'No weekly days are open. You can still set special hours for a date.'}</Text> : null}
        {!availability.valid ? <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>Closing time must be after opening time.</Text> : null}
        <SellerButton label="Save availability" disabled={!availability.valid || busy} isLoading={busy} onPress={() => void availability.save()} />
        {saved ? <Text accessibilityLiveRegion="polite" style={{ color: colors.successText }}>Availability saved.</Text> : null}
      </> : null}
    </View>
  );
}
