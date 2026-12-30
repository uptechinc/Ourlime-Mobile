import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { toast } from 'sonner-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import { useChatIdentity } from '@/lib/hooks/useChatIdentity';
import { useGroupChatMembers } from '@/lib/hooks/useGroupChat';
import { useGroupChatHome } from '@/lib/hooks/useGroupChatHome';
import { describeSkipped, VISIBILITY_CHOICES, WHO_CHOICES } from '@/lib/messaging/groupChatText';
import { groupChatRoute } from '@/lib/navigation/groupChatRoutes';
import { groupChatErrorMessage, groupChatService } from '@/lib/services/GroupChatService';
import { GROUP_CHAT_LIMITS, type GroupChatPerson, type GroupChatVisibility, type GroupChatWho } from '@/lib/types/groupChat';
import SectionLabel from '../info/SectionLabel';
import PeoplePickerSheet from '../invite/PeoplePickerSheet';
import AudienceChoices from './AudienceChoices';
import ChatIdentityFields from './ChatIdentityFields';
import ChosenPeopleRow from './ChosenPeopleRow';
import FormSheet from './FormSheet';

type CreateGroupChatSheetProps = {
  visible: boolean;
  communityId: string;
  communityTitle: string;
  /** The Community's Announcements chat, whose members are everyone in it; '' when unknown. */
  announcementsChatId: string;
  viewerId: string;
  /** Already chosen, for a group with the same people as another one. */
  initialPeople?: GroupChatPerson[];
  onCreated?: () => void;
  onClose: () => void;
};

export default function CreateGroupChatSheet(props: CreateGroupChatSheetProps) {
  return props.visible ? <CreateGroupChatContent {...props} /> : null;
}

function CreateGroupChatContent({ communityId, communityTitle, announcementsChatId, viewerId, initialPeople, onCreated, onClose }: CreateGroupChatSheetProps) {
  const router = useRouter();
  const identity = useChatIdentity();
  const [id] = useState(() => groupChatService.newId());
  const [isForEveryone, setIsForEveryone] = useState(!initialPeople);
  const { members } = useGroupChatMembers(isForEveryone ? '' : announcementsChatId);
  const memberCount = useGroupChatHome(communityId)?.memberCount;
  const [people, setPeople] = useState<GroupChatPerson[]>(initialPeople ?? []);
  const [visibility, setVisibility] = useState<GroupChatVisibility>('open');
  const [whoCanSend, setWhoCanSend] = useState<GroupChatWho>('all');
  const [isPicking, setIsPicking] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const nameById = useMemo(() => new Map([...members, ...people].map((person) => [person.userId, person.name])), [members, people]);

  const create = async (): Promise<void> => {
    setIsSaving(true);
    setErrorMessage(null);
    try {
      const values = await identity.prepare();
      const { chatId, skipped } = await groupChatService.call<'create'>({
        action: 'create', id, communityId, ...values, isForEveryone, whoCanSend,
        visibility: isForEveryone ? 'open' : visibility, memberIds: isForEveryone ? [] : people.map((person) => person.userId),
      });
      onClose();
      onCreated?.();
      router.push(groupChatRoute(chatId));
      const notice = describeSkipped(skipped, (userId) => nameById.get(userId) ?? '');
      if (notice) toast.warning(notice);
    } catch (error: unknown) {
      setErrorMessage(groupChatErrorMessage(error, 'Could not create the group. Try again.'));
      setIsSaving(false);
    }
  };

  return (
    <FormSheet title="New group" actionLabel={isForEveryone ? 'Create and add everyone' : 'Create'} isActionDisabled={!identity.name.trim()} isSaving={isSaving} savingLabel="Creating the group…" errorMessage={errorMessage} onAction={() => void create()} onClose={onClose}>
      <ChatIdentityFields
        photoUri={identity.photoUri} onPickPhoto={() => void identity.pickPhoto()} onRemovePhoto={identity.removePhoto}
        name={identity.name} onChangeName={identity.setName} nameLabel="Group name"
        description={identity.description} onChangeDescription={identity.setDescription} descriptionLimit={GROUP_CHAT_LIMITS.descriptionLength} isDisabled={isSaving}
      />
      <SectionLabel text="Who is in it" />
      <AudienceChoices communityTitle={communityTitle} memberCount={memberCount} isForEveryone={isForEveryone} isDisabled={isSaving} onChange={setIsForEveryone} />
      {isForEveryone ? null : (
        <>
          <ChosenPeopleRow people={people} isDisabled={isSaving} onPress={() => setIsPicking(true)} />
          <SectionLabel text="Who can join" />
          <View accessibilityRole="radiogroup">
            {VISIBILITY_CHOICES.map((choice) => (
              <PickerRow key={choice.value} label={choice.label} detail={choice.detail} isSelected={visibility === choice.value} isDisabled={isSaving} onPress={() => setVisibility(choice.value)} />
            ))}
          </View>
        </>
      )}
      <SectionLabel text="Who can send" />
      <View accessibilityRole="radiogroup">
        {WHO_CHOICES.map((choice) => (
          <PickerRow key={choice.value} label={choice.label} isSelected={whoCanSend === choice.value} isDisabled={isSaving} onPress={() => setWhoCanSend(choice.value)} />
        ))}
      </View>
      <PeoplePickerSheet
        visible={isPicking} title="Add people" actionLabel="Done" first={members} outsideNote="Not in the Community yet" initial={people}
        viewerId={viewerId} onSubmit={setPeople} onClose={() => setIsPicking(false)}
      />
    </FormSheet>
  );
}
