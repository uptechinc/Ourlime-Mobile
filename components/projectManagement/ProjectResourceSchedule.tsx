import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { CalendarDays } from 'lucide-react-native';
import { PanelHeader } from '@/components/projectManagement/ProjectPanelParts';
import { ProjectButton, ProjectSection, ProjectSegmented } from '@/components/projectManagement/ProjectUiParts';
import DateTimeField from '@/components/ui/DateTimeField';
import FilterSheet, { readSingleFilter } from '@/components/ui/FilterSheet';
import ProjectResourceInventoryPanel from './ProjectResourceInventoryPanel';
import ProjectResourceLibraryPanel from './ProjectResourceLibraryPanel';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useProjectResourceEditor } from '@/lib/hooks/useProjectResourceEditor';
import { localDateKey, parseDateKey } from '@/lib/services/ProjectDateRules';
import { formatCalendarDate } from '@/components/projectManagement/projectFormat';
import { latestProjectResourceDate, PROJECT_RESOURCE_MAX_QUANTITY, PROJECT_RESOURCE_KINDS, projectResourceTimingLabel } from '@/lib/types/projectResources';

type ProjectResourceScheduleProps = { projectId: string };

export default function ProjectResourceSchedule({ projectId }: ProjectResourceScheduleProps) {
  const { colors } = useAppTheme();
  const [date, setDate] = useState(() => new Date());
  const [open, setOpen] = useState(false);
  const dateKey = localDateKey(date);
  return (
    <ProjectSection>
      <PanelHeader icon={<CalendarDays size={18} color={colors.accent} />} title="Resource reservations" description="Reserve shared equipment and spaces."
        action={<ProjectButton variant="secondary" label={open ? 'Close' : 'Open'} accessibilityLabel={open ? 'Close resource reservations' : 'Open resource reservations'} onPress={() => setOpen(!open)} />} />
      {open ? <View style={{ gap: 12 }}>
        <Text style={{ color: colors.secondaryText }}>Use the local time for the resource.</Text>
        <DateTimeField label="Reservation date" mode="date" value={date} placeholder="Choose a date" onChange={setDate} />
        <ProjectResourceDay key={`${projectId}:${dateKey}`} projectId={projectId} date={dateKey} />
      </View> : null}
    </ProjectSection>
  );
}

type ProjectResourceDayProps = ProjectResourceScheduleProps & { date: string };

function ProjectResourceDay({ projectId, date }: ProjectResourceDayProps) {
  const { colors } = useAppTheme();
  const editor = useProjectResourceEditor(projectId, date);
  const { schedule, draft, busy } = editor;
  const removing = schedule?.bookings.find((booking) => booking.id === editor.removeId);
  const draftStartDate = draft?.startDate ?? date;
  const [choosingResource, setChoosingResource] = useState(false);
  const savedResources = schedule?.inventory?.items.filter((item) => !item.archived) ?? [];
  const savedResource = savedResources.find((item) => item.resourceName === draft?.resourceName && item.kind === draft?.kind);
  const savedResourceId = savedResource?.id ?? '';
  const savedQuantity = schedule?.bookings.find((item) => item.id === draft?.id)?.quantity ?? 1;
  const showQuantity = schedule?.quantityVersion === 1 && ((savedResource?.libraryLink?.stock ?? savedResource?.stock ?? 1) > 1 || savedQuantity > 1);

  return <View style={{ gap: 12 }}>
    {busy && !schedule ? <Text accessibilityLiveRegion="polite" style={{ color: colors.secondaryText }}>Loading reservations…</Text> : null}
    {editor.error ? <View style={{ gap: 8 }}>
      <Text accessibilityRole="alert" style={{ color: colors.destructiveText }}>{editor.error}</Text>
      <ProjectButton label="Reload reservations" variant="secondary" isDisabled={busy} onPress={() => void editor.reload()} />
    </View> : null}
    {editor.notice ? <Text accessibilityLiveRegion="polite" style={{ color: colors.text }}>{editor.notice}</Text> : null}
    {schedule?.inventory ? <ProjectResourceInventoryPanel inventory={schedule.inventory} canEdit={schedule.canEdit} busy={busy} supportsQuantities={schedule.quantityVersion === 1} onSave={editor.handleSaveInventory} /> : null}
    {schedule?.canLinkLibrary && schedule.inventory ? (
      <ProjectResourceLibraryPanel projectId={projectId} inventory={schedule.inventory} disabled={busy} onLinksChanged={() => void editor.reload()} />
    ) : null}
    {schedule?.sharedBlocks?.length ? <View style={{ gap: 4 }} accessibilityLabel="Shared resources unavailable this day">
      <Text style={{ color: colors.text, fontWeight: '700' }}>Unavailable (another of the owner&apos;s projects)</Text>
      {schedule.sharedBlocks.map((block, index) => (
        <Text key={`${block.kind}:${block.resourceName}:${block.start}:${block.end}:${index}`} style={{ color: colors.secondaryText }}>
          {block.resourceName} · {block.start} to {block.end}{block.quantity > 1 ? ` · ${block.quantity} units` : ''}
        </Text>
      ))}
    </View> : null}
    {schedule?.overCapacity?.map(({ kind, resourceName, peak, stock }) => (
      <Text key={`${kind}:${resourceName}`} accessibilityLiveRegion="polite" style={{ color: colors.destructiveText }}>
        {resourceName} has {stock} stocked and up to {peak} reserved this day.
      </Text>
    ))}
    {schedule && schedule.bookings.length === 0 ? <Text style={{ color: colors.secondaryText }}>No reservations for this day.</Text> : null}
    {schedule?.bookings.map((booking) => <View key={booking.id} style={{ gap: 5, borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 12 }}>
      <Text style={{ color: colors.text, fontWeight: '700' }}>{booking.resourceName}</Text>
      <Text style={{ color: colors.secondaryText }}>{PROJECT_RESOURCE_KINDS.find(({ value }) => value === booking.kind)?.label} · {projectResourceTimingLabel(booking)}{(booking.quantity ?? 1) > 1 ? ` · ${booking.quantity} units` : ''}</Text>
      {booking.purpose ? <Text style={{ color: colors.secondaryText }}>{booking.purpose}</Text> : null}
      {schedule.canEdit ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <ProjectButton label="Edit" accessibilityLabel={`Edit ${booking.resourceName} at ${booking.start}`} variant="secondary" isDisabled={busy} onPress={() => editor.handleBegin(booking)} />
        <ProjectButton label="Remove" accessibilityLabel={`Remove ${booking.resourceName} at ${booking.start}`} variant="secondary" isDisabled={busy} onPress={() => { editor.setDraft(null); editor.setRemoveId(booking.id); }} />
      </View> : null}
    </View>)}
    {removing && schedule?.canEdit ? <View style={{ gap: 8 }}>
      <Text style={{ color: colors.text, fontWeight: '700' }}>Remove the reservation for {removing.resourceName}?</Text>
      {removing.startDate ? <Text style={{ color: colors.secondaryText }}>This frees the full reservation from {projectResourceTimingLabel(removing)}.</Text> : null}
      <ProjectButton label="Keep reservation" variant="secondary" isDisabled={busy} onPress={() => editor.setRemoveId(null)} />
      <ProjectButton label="Remove reservation" variant="danger" isDisabled={busy} onPress={() => void editor.handleRemove()} />
    </View> : null}
    {draft && schedule?.canEdit ? <View style={{ gap: 8 }}>
      {savedResources.length > 0 ? <ProjectButton label="Choose saved resource" variant="secondary" isDisabled={busy} onPress={() => setChoosingResource(true)} /> : null}
      {choosingResource ? <FilterSheet visible title="Choose saved resource" applyLabel="Use resource"
        groups={[{ key: 'resource', label: 'Project inventory', value: savedResourceId, defaultValue: '', options: savedResources.map((item) => ({
          value: item.id, label: `${item.resourceName} (${PROJECT_RESOURCE_KINDS.find(({ value }) => value === item.kind)?.label}${(item.stock ?? 1) > 1 ? ` · ${item.stock} stocked` : ''})`,
        })) }]}
        onClose={() => setChoosingResource(false)} onApply={(values) => {
          const id = readSingleFilter(values, 'resource');
          const item = savedResources.find((entry) => entry.id === id);
          if (item && item.id !== savedResourceId) editor.setDraft({ ...draft, resourceName: item.resourceName, kind: item.kind, quantity: undefined });
          setChoosingResource(false);
        }} /> : null}
      {!busy ? <ProjectSegmented accessibilityLabel="Resource type" options={PROJECT_RESOURCE_KINDS} value={draft.kind}
        onChange={(kind) => editor.setDraft({ ...draft, kind, quantity: undefined })} /> : null}
      <ProjectResourceField label="Resource name" value={draft.resourceName} maxLength={80} editable={!busy} onChangeText={(resourceName) => editor.setDraft({ ...draft, resourceName, quantity: undefined })} />
      {showQuantity ? <ProjectResourceField label="Units to reserve" value={draft.quantity === 0 ? '' : String(draft.quantity ?? 1)}
        maxLength={String(PROJECT_RESOURCE_MAX_QUANTITY).length} editable={!busy} inputMode="numeric" onChangeText={(value) => {
          if (/^\d*$/.test(value)) editor.setDraft({ ...draft, quantity: Number(value) });
        }} /> : null}
      {schedule.rangeVersion === 1 ? <>
        <Text style={{ color: colors.secondaryText }}>Start date {formatCalendarDate(draftStartDate)}</Text>
        <DateTimeField label="End date" mode="date" value={parseDateKey(draft.endDate ?? date)} placeholder="Choose an end date"
          minimumDate={parseDateKey(date) ?? undefined} maximumDate={parseDateKey(latestProjectResourceDate(draftStartDate)) ?? undefined}
          disabled={busy} onChange={(value) => editor.setDraft({ ...draft, endDate: localDateKey(value) })} />
      </> : null}
      <ProjectResourceField label="Start time (HH:MM)" value={draft.start} maxLength={5} editable={!busy} onChangeText={(start) => editor.setDraft({ ...draft, start })} />
      <ProjectResourceField label="End time (HH:MM)" value={draft.end} maxLength={5} editable={!busy} onChangeText={(end) => editor.setDraft({ ...draft, end })} />
      <ProjectResourceField label="Purpose (optional)" value={draft.purpose} maxLength={160} editable={!busy} onChangeText={(purpose) => editor.setDraft({ ...draft, purpose })} />
      <ProjectButton label="Save reservation" isDisabled={busy} onPress={() => void editor.handleSave()} />
      <ProjectButton label="Cancel" variant="secondary" isDisabled={busy} onPress={() => editor.setDraft(null)} />
    </View> : schedule?.canEdit && !removing ? <ProjectButton label="New reservation" variant="secondary" isDisabled={busy} onPress={() => editor.handleBegin()} /> : null}
  </View>;
}

type ProjectResourceFieldProps = { label: string; value: string; maxLength: number; editable: boolean; inputMode?: 'numeric'; onChangeText: (value: string) => void };

function ProjectResourceField({ label, value, maxLength, editable, inputMode, onChangeText }: ProjectResourceFieldProps) {
  const { colors } = useAppTheme();
  return <View style={{ gap: 4 }}>
    <Text style={{ color: colors.text, fontWeight: '700' }}>{label}</Text>
    <TextInput accessibilityLabel={label} value={value} maxLength={maxLength} editable={editable} inputMode={inputMode} onChangeText={onChangeText}
      style={{ color: colors.text, backgroundColor: colors.input, borderWidth: 1, borderColor: colors.border, borderRadius: 12, minHeight: 46, paddingHorizontal: 12 }} />
  </View>;
}
