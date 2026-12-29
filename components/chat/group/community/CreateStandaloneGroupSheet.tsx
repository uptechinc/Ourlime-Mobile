import { useState } from 'react';
import { useRouter } from 'expo-router';
import { toast } from 'sonner-native';
import { useChatIdentity } from '@/lib/hooks/useChatIdentity';
import { describeSkipped } from '@/lib/messaging/groupChatText';
import { groupChatRoute } from '@/lib/navigation/groupChatRoutes';
import { groupChatErrorMessage, groupChatService } from '@/lib/services/GroupChatService';
import { GROUP_CHAT_LIMITS, type GroupChatPerson } from '@/lib/types/groupChat';
import PeoplePickerSheet from '../invite/PeoplePickerSheet';
import ChatIdentityFields from './ChatIdentityFields';
import ChosenPeopleRow from './ChosenPeopleRow';
import FormSheet from './FormSheet';

type CreateStandaloneGroupSheetProps = {
  viewerId: string;
  /** Already chosen, for a group with the same people as another one. */
  initialPeople?: GroupChatPerson[];
  onClose: () => void;
};

const NOBODY: GroupChatPerson[] = [];

/** A group outside any Community: a name, a photo and the people in it. Mount it only while open. */
export default function CreateStandaloneGroupSheet({ viewerId, initialPeople = NOBODY, onClose }: CreateStandaloneGroupSheetProps) {
  const router = useRouter();
  const identity = useChatIdentity();
  const [id] = useState(() => groupChatService.newId());
  const [people, setPeople] = useState(initialPeople);
  const [isPicking, setIsPicking] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const create = async (): Promise<void> => {
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const values = await identity.prepare();
      const { chatId, skipped } = await groupChatService.call<'create_group'>({ action: 'create_group', id, ...values, whoCanSend: 'all', memberIds: people.map((person) => person.userId) });
      onClose();
      router.push(groupChatRoute(chatId));
      const nameById = new Map(people.map((person) => [person.userId, person.name]));
      const notice = describeSkipped(skipped, (userId) => nameById.get(userId) ?? '');
      if (notice) toast.warning(notice);
    } catch (error: unknown) {
      console.error('[CreateStandaloneGroupSheet.create] Error:', error);
      setErrorMessage(groupChatErrorMessage(error, 'Could not create the group. Try again.'));
      setIsSaving(false);
    }
  };

  return (
    <FormSheet isTall={false} title="New group" actionLabel="Create" isActionDisabled={!identity.name.trim()} isSaving={isSaving} savingLabel="Creating the group…" errorMessage={errorMessage} onAction={() => void create()} onClose={onClose}>
      <ChatIdentityFields
        photoUri={identity.photoUri} onPickPhoto={() => void identity.pickPhoto()} onRemovePhoto={identity.removePhoto}
        name={identity.name} onChangeName={identity.setName} nameLabel="Group name"
        description={identity.description} onChangeDescription={identity.setDescription} descriptionLimit={GROUP_CHAT_LIMITS.descriptionLength} isDisabled={isSaving}
      />
      <ChosenPeopleRow people={people} isDisabled={isSaving} onPress={() => setIsPicking(true)} />
      <PeoplePickerSheet visible={isPicking} title="Add people" actionLabel="Done" initial={people} viewerId={viewerId} onSubmit={setPeople} onClose={() => setIsPicking(false)} />
    </FormSheet>
  );
}
