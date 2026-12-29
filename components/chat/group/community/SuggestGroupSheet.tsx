import { useState } from 'react';
import { View } from 'react-native';
import { toast } from 'sonner-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import { useChatIdentity } from '@/lib/hooks/useChatIdentity';
import { VISIBILITY_CHOICES } from '@/lib/messaging/groupChatText';
import { groupChatErrorMessage, groupChatService } from '@/lib/services/GroupChatService';
import { GROUP_CHAT_LIMITS, type GroupChatVisibility } from '@/lib/types/groupChat';
import SectionLabel from '../info/SectionLabel';
import SheetNote from '../info/SheetNote';
import ChatIdentityFields from './ChatIdentityFields';
import FormSheet from './FormSheet';

type SuggestGroupSheetProps = { communityId: string; communityTitle: string; onSuggested: () => void; onClose: () => void };

/** A member who may not make groups asks the Community's staff for one. Mount it only while open. */
export default function SuggestGroupSheet({ communityId, communityTitle, onSuggested, onClose }: SuggestGroupSheetProps) {
  const identity = useChatIdentity();
  const [id] = useState(() => groupChatService.newId());
  const [visibility, setVisibility] = useState<GroupChatVisibility>('open');
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const send = async (): Promise<void> => {
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const values = await identity.prepare();
      await groupChatService.call<'suggest_group'>({ action: 'suggest_group', id, communityId, ...values, visibility });
      onClose();
      onSuggested();
      toast.success('Sent to the Community admins');
    } catch (error: unknown) {
      console.error('[SuggestGroupSheet.send] Error:', error);
      setErrorMessage(groupChatErrorMessage(error, 'The suggestion was not sent. Try again.'));
      setIsSaving(false);
    }
  };

  return (
    <FormSheet title="Suggest a group" actionLabel="Send" isActionDisabled={!identity.name.trim()} isSaving={isSaving} savingLabel="Sending the suggestion…" errorMessage={errorMessage} onAction={() => void send()} onClose={onClose}>
      <SheetNote text={`An admin of ${communityTitle} decides. When they approve it, you run the group.`} />
      <ChatIdentityFields
        photoUri={identity.photoUri} onPickPhoto={() => void identity.pickPhoto()} onRemovePhoto={identity.removePhoto}
        name={identity.name} onChangeName={identity.setName} nameLabel="Group name"
        description={identity.description} onChangeDescription={identity.setDescription} descriptionLimit={GROUP_CHAT_LIMITS.descriptionLength} isDisabled={isSaving}
      />
      <SectionLabel text="Who can join" />
      <View accessibilityRole="radiogroup">
        {VISIBILITY_CHOICES.map((choice) => <PickerRow key={choice.value} label={choice.label} detail={choice.detail} isSelected={visibility === choice.value} isDisabled={isSaving} onPress={() => setVisibility(choice.value)} />)}
      </View>
    </FormSheet>
  );
}
