import { useState } from 'react';
import { useRouter } from 'expo-router';
import { useChatIdentity } from '@/lib/hooks/useChatIdentity';
import { communityChatsRoute } from '@/lib/navigation/groupChatRoutes';
import { groupChatErrorMessage, groupChatService } from '@/lib/services/GroupChatService';
import type { GroupChatPerson } from '@/lib/types/groupChat';
import SheetNote from '../info/SheetNote';
import PeoplePickerSheet from '../invite/PeoplePickerSheet';
import ChatIdentityFields from './ChatIdentityFields';
import ChosenPeopleRow from './ChosenPeopleRow';
import FormSheet from './FormSheet';

const DESCRIPTION_LIMIT = 300;
const NAME_MINIMUM = 3;

type CreateCommunitySheetProps = { visible: boolean; viewerId: string; onClose: () => void };

export default function CreateCommunitySheet(props: CreateCommunitySheetProps) {
  return props.visible ? <CreateCommunityContent {...props} /> : null;
}

function CreateCommunityContent({ viewerId, onClose }: CreateCommunitySheetProps) {
  const router = useRouter();
  const identity = useChatIdentity();
  const [id] = useState(() => groupChatService.newId());
  const [people, setPeople] = useState<GroupChatPerson[]>([]);
  const [isPicking, setIsPicking] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const create = async (): Promise<void> => {
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const { name, description, imageUrl } = await identity.prepare();
      const { communityId } = await groupChatService.call<'create_community'>({ action: 'create_community', id, title: name, description, imageUrl, memberIds: people.map((person) => person.userId) });
      onClose();
      router.push(communityChatsRoute(communityId));
    } catch (error: unknown) {
      setErrorMessage(groupChatErrorMessage(error, 'Could not create the Community. Try again.'));
      setIsSaving(false);
    }
  };

  return (
    <FormSheet isTall={false} title="New community" actionLabel="Create" isActionDisabled={identity.name.trim().length < NAME_MINIMUM} isSaving={isSaving} savingLabel="Creating the Community…" errorMessage={errorMessage} onAction={() => void create()} onClose={onClose}>
      <SheetNote text="A private place for your company, club or family. It starts with an Announcements chat and a General chat; add more chats at any time." />
      <ChatIdentityFields
        photoUri={identity.photoUri} onPickPhoto={() => void identity.pickPhoto()} onRemovePhoto={identity.removePhoto}
        name={identity.name} onChangeName={identity.setName} nameLabel="Community name"
        description={identity.description} onChangeDescription={identity.setDescription} descriptionLimit={DESCRIPTION_LIMIT} isDisabled={isSaving}
      />
      <ChosenPeopleRow people={people} isDisabled={isSaving} onPress={() => setIsPicking(true)} />
      <PeoplePickerSheet visible={isPicking} title="Add people" actionLabel="Done" initial={people} viewerId={viewerId} onSubmit={setPeople} onClose={() => setIsPicking(false)} />
    </FormSheet>
  );
}
