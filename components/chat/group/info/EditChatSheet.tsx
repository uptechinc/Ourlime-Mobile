import { useState } from 'react';
import { useChatIdentity } from '@/lib/hooks/useChatIdentity';
import { groupChatErrorMessage } from '@/lib/services/GroupChatService';
import { GROUP_CHAT_LIMITS, type GroupChat, type GroupChatSettingsInput } from '@/lib/types/groupChat';
import ChatIdentityFields from '../community/ChatIdentityFields';
import FormSheet from '../community/FormSheet';

type EditChatSheetProps = { visible: boolean; chat: GroupChat; onSave: (changes: GroupChatSettingsInput) => Promise<void>; onClose: () => void };

/** Photo, name and description of a chat. */
export default function EditChatSheet(props: EditChatSheetProps) {
  return props.visible ? <EditChatContent {...props} /> : null;
}

function EditChatContent({ chat, onSave, onClose }: EditChatSheetProps) {
  const [start] = useState({ name: chat.name, description: chat.description, imageUrl: chat.imageUrl });
  const identity = useChatIdentity(start);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const save = async (): Promise<void> => {
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const values = await identity.prepare();
      // Only what this person changed, so someone else's edit in the meantime is not undone.
      const changes: GroupChatSettingsInput = {
        ...(values.name !== start.name ? { name: values.name } : {}),
        ...(values.description !== start.description ? { description: values.description } : {}),
        ...(values.imageUrl !== start.imageUrl ? { imageUrl: values.imageUrl } : {}),
      };
      await onSave(changes);
      onClose();
    } catch (error: unknown) {
      setErrorMessage(groupChatErrorMessage(error, 'Could not save the changes. Try again.'));
      setIsSaving(false);
    }
  };

  return (
    <FormSheet title="Edit group" actionLabel="Save" isActionDisabled={!identity.name.trim() || !identity.isChanged} isSaving={isSaving} savingLabel="Saving…" errorMessage={errorMessage} onAction={() => void save()} onClose={onClose}>
      <ChatIdentityFields
        photoUri={identity.photoUri} onPickPhoto={() => void identity.pickPhoto()} onRemovePhoto={identity.removePhoto}
        name={identity.name} onChangeName={identity.setName} nameLabel="Group name"
        description={identity.description} onChangeDescription={identity.setDescription} descriptionLimit={GROUP_CHAT_LIMITS.descriptionLength} isDisabled={isSaving}
      />
    </FormSheet>
  );
}
