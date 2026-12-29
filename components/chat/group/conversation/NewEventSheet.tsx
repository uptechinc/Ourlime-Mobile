import { useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import FormSheet from '@/components/chat/group/community/FormSheet';
import DateTimeField from '@/components/ui/DateTimeField';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GroupEvent, GroupEventInput } from '@/lib/types/groupChat';

type NewEventSheetProps = {
  /** The event being changed; null for a new one. */
  event: GroupEvent | null;
  /** Answers whether the sheet may close. */
  onSave: (event: GroupEventInput) => Promise<boolean>;
  onClose: () => void;
};

const TITLE_LENGTH = 120;
const PLACE_LENGTH = 200;
const DESCRIPTION_LENGTH = 2000;

/** Tomorrow at the next full hour. */
function defaultStart(): Date {
  const start = new Date();
  start.setDate(start.getDate() + 1);
  start.setHours(start.getHours() + 1, 0, 0, 0);
  return start;
}

/** Writing or changing an event. Mount it only while open. */
export default function NewEventSheet({ event, onSave, onClose }: NewEventSheetProps) {
  const { colors } = useAppTheme();
  const [title, setTitle] = useState(event?.title ?? '');
  const [startsAt, setStartsAt] = useState<Date>(() => (event ? new Date(event.startsAt) : defaultStart()));
  const [endsAt, setEndsAt] = useState<Date | null>(event?.endsAt ? new Date(event.endsAt) : null);
  const [place, setPlace] = useState(event?.place ?? '');
  const [description, setDescription] = useState(event?.description ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const field = [styles.field, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }];

  const handleSave = async (): Promise<void> => {
    if (startsAt.getTime() !== event?.startsAt && startsAt.getTime() <= Date.now()) { setProblem('Choose a start that is still to come.'); return; }
    if (endsAt && endsAt <= startsAt) { setProblem('The event must end after it starts.'); return; }
    setProblem(null);
    setIsSaving(true);
    const isSaved = await onSave({ title: title.trim(), place: place.trim(), description: description.trim(), startsAt: startsAt.getTime(), ...(endsAt ? { endsAt: endsAt.getTime() } : {}) });
    setIsSaving(false);
    if (isSaved) onClose();
  };

  return (
    <FormSheet
      title={event ? 'Change event' : 'New event'} actionLabel={event ? 'Save' : 'Send'} isActionDisabled={!title.trim()} isSaving={isSaving} savingLabel="Saving the event…"
      errorMessage={problem} onAction={() => void handleSave()} onClose={onClose}
    >
      <View style={styles.form}>
        <TextInput value={title} onChangeText={setTitle} autoFocus={!event} editable={!isSaving} maxLength={TITLE_LENGTH} placeholder="Event name" placeholderTextColor={colors.mutedText} accessibilityLabel="Event name" style={field} />
        <DateTimeField label="Starts" mode="datetime" placeholder="Choose a day and time" value={startsAt} minimumDate={new Date()} onChange={setStartsAt} disabled={isSaving} labelStyle={styles.label} />
        <DateTimeField label="Ends (optional)" mode="datetime" placeholder="No end time" value={endsAt} minimumDate={startsAt} onChange={setEndsAt} onClear={() => setEndsAt(null)} disabled={isSaving} labelStyle={styles.label} />
        <TextInput value={place} onChangeText={setPlace} editable={!isSaving} maxLength={PLACE_LENGTH} placeholder="Place (optional)" placeholderTextColor={colors.mutedText} accessibilityLabel="Place, optional" style={field} />
        <TextInput value={description} onChangeText={setDescription} editable={!isSaving} maxLength={DESCRIPTION_LENGTH} multiline textAlignVertical="top" placeholder="Description (optional)" placeholderTextColor={colors.mutedText} accessibilityLabel="Description, optional" style={[field, styles.description]} />
        {event ? <Text style={{ color: colors.mutedText, fontSize: 13, lineHeight: 18 }}>Answers people gave stay as they are.</Text> : null}
      </View>
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  form: { gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  field: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 },
  label: { fontSize: 13 },
  description: { minHeight: 96, maxHeight: 180 },
});
