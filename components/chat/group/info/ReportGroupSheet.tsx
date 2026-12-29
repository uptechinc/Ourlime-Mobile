import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { toast } from 'sonner-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { groupChatErrorMessage, groupChatService } from '@/lib/services/GroupChatService';
import { REPORT_REASONS } from '@/lib/services/ModerationService';
import FormSheet from '../community/FormSheet';
import SectionLabel from './SectionLabel';
import SheetNote from './SheetNote';

type ReportGroupSheetProps = { chatId: string; name: string; onClose: () => void };

const DETAILS_LENGTH = 1000;

/** Tells Ourlime's moderators about a group. */
export default function ReportGroupSheet({ chatId, name, onClose }: ReportGroupSheetProps) {
  const { colors } = useAppTheme();
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const send = async (): Promise<void> => {
    setIsSending(true);
    setErrorMessage(null);
    try {
      await groupChatService.call<'report_group'>({ action: 'report_group', chatId, reason, details: details.trim() });
      onClose();
      toast.success('Report sent');
    } catch (error: unknown) {
      console.error('[ReportGroupSheet.send] Error:', error);
      setErrorMessage(groupChatErrorMessage(error, 'The report was not sent. Try again.'));
      setIsSending(false);
    }
  };
  return (
    <FormSheet title={`Report ${name}`} actionLabel="Send" isActionDisabled={!reason} isSaving={isSending} savingLabel="Sending the report…" errorMessage={errorMessage} onAction={() => void send()} onClose={onClose}>
      <SheetNote text="Ourlime's moderators look at it. Nobody in the group is told." />
      <View accessibilityRole="radiogroup" accessibilityLabel="Reason">
        {Object.values(REPORT_REASONS).map((group) => (
          <View key={group.label}>
            <SectionLabel text={group.label} />
            {group.reasons.map((entry) => <PickerRow key={entry} label={entry} isSelected={reason === entry} isDisabled={isSending} onPress={() => setReason(entry)} />)}
          </View>
        ))}
      </View>
      <SectionLabel text="What happened (optional)" />
      <TextInput value={details} onChangeText={setDetails} editable={!isSending} multiline maxLength={DETAILS_LENGTH} textAlignVertical="top" placeholder="Tell us more" placeholderTextColor={colors.mutedText} accessibilityLabel="What happened, optional" style={[styles.details, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]} />
    </FormSheet>
  );
}

const styles = StyleSheet.create({ details: { minHeight: 96, marginHorizontal: 16, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 } });
