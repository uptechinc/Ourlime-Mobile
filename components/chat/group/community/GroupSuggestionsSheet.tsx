import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RotateCcw } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { PROJECT_ACTION_GREEN } from '@/components/projectManagement/ProjectUiParts';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { labelOf, VISIBILITY_CHOICES } from '@/lib/messaging/groupChatText';
import { groupChatErrorMessage, groupChatService } from '@/lib/services/GroupChatService';
import type { GroupChatSuggestion } from '@/lib/types/groupChat';
import SheetNote from '../info/SheetNote';
import GroupChatAvatar from '../list/GroupChatAvatar';

type GroupSuggestionsSheetProps = {
  communityId: string;
  /** Staff answer everyone's suggestions; a member sees and takes back their own. */
  canReview: boolean;
  onChanged: () => void;
  onClose: () => void;
};
type Answer = 'approve' | 'decline' | 'cancel';

/** Groups that members asked for. Mount it only while open. */
export default function GroupSuggestionsSheet({ communityId, canReview, onChanged, onClose }: GroupSuggestionsSheetProps) {
  const { colors } = useAppTheme();
  const [suggestions, setSuggestions] = useState<GroupChatSuggestion[] | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async (): Promise<void> => {
    setErrorMessage(null);
    try {
      setSuggestions((await groupChatService.call<'group_suggestions'>({ action: 'group_suggestions', communityId })).suggestions);
    } catch (error: unknown) {
      setErrorMessage(groupChatErrorMessage(error, 'Could not load the suggestions.'));
    }
  }, [communityId]);
  useEffect(() => { void load(); }, [load]);

  const answer = async (suggestion: GroupChatSuggestion, choice: Answer): Promise<void> => {
    setBusyId(suggestion.id);
    try {
      if (choice === 'cancel') await groupChatService.call<'cancel_group_suggestion'>({ action: 'cancel_group_suggestion', suggestionId: suggestion.id });
      else await groupChatService.call<'review_group_suggestion'>({ action: 'review_group_suggestion', suggestionId: suggestion.id, approve: choice === 'approve' });
      setSuggestions((current) => current?.filter((entry) => entry.id !== suggestion.id) ?? null);
      toast.success(choice === 'approve' ? `${suggestion.name} is ready` : choice === 'decline' ? 'Suggestion declined' : 'Suggestion taken back');
      onChanged();
    } catch (error: unknown) {
      console.error('[GroupSuggestionsSheet.answer] Error:', error);
      toast.error(groupChatErrorMessage(error, 'That was not saved. Try again.'));
      void load();
    }
    setBusyId('');
  };

  const button = (suggestion: GroupChatSuggestion, choice: Answer, label: string) => (
    <Pressable
      accessibilityRole="button" accessibilityLabel={`${label} ${suggestion.name}`} accessibilityState={{ disabled: busyId !== '' }} disabled={busyId !== ''}
      onPress={() => void answer(suggestion, choice)} style={[styles.button, { backgroundColor: choice === 'approve' ? PROJECT_ACTION_GREEN : colors.control, opacity: busyId ? 0.5 : 1 }]}
    >
      <Text style={{ color: choice === 'approve' ? '#ffffff' : colors.text, fontSize: 14, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );

  return (
    <PickerSheet visible title={canReview ? 'Suggested groups' : 'Groups you suggested'} onClose={onClose}>
      {errorMessage && !suggestions ? (
        <>
          <SheetNote text={errorMessage} />
          <PickerRow role="button" label="Try again" leading={<RotateCcw size={20} color={colors.icon} />} onPress={() => void load()} />
        </>
      ) : suggestions === null ? <ActivityIndicator accessibilityLabel="Loading the suggestions" color={colors.accent} style={{ paddingVertical: 24 }} />
        : suggestions.length === 0 ? <SheetNote text="No suggestions are waiting." /> : (
          <ScrollView>
            {suggestions.map((suggestion) => (
              <View key={suggestion.id} style={[styles.suggestion, { borderBottomColor: colors.border }]}>
                <View style={styles.identity}>
                  <GroupChatAvatar name={suggestion.name} imageUrl={suggestion.imageUrl} size={44} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700' }}>{suggestion.name}</Text>
                    <Text style={{ color: colors.mutedText, fontSize: 13 }}>{[canReview ? suggestion.suggestedByName : '', labelOf(VISIBILITY_CHOICES, suggestion.visibility)].filter(Boolean).join(' · ')}</Text>
                    {suggestion.description ? <Text style={{ marginTop: 4, color: colors.secondaryText, fontSize: 14, lineHeight: 20 }}>{suggestion.description}</Text> : null}
                  </View>
                </View>
                <View style={styles.buttons}>
                  {canReview ? <>{button(suggestion, 'decline', 'Decline')}{button(suggestion, 'approve', 'Approve')}</> : button(suggestion, 'cancel', 'Take back')}
                </View>
              </View>
            ))}
          </ScrollView>
        )}
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  suggestion: { gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  identity: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  button: { minHeight: 44, minWidth: 88, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16, borderRadius: 12 },
});
