import { useState } from 'react';
import { View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { useRouter, type Href } from 'expo-router';
import { UserPlus } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import UserAvatar from '@/components/ui/UserAvatar';
import type { ConversationEntry } from '@/lib/messaging/MessagingService';
import SheetSearch from '../info/SheetSearch';
import ChatListNotice from './ChatListNotice';
import ChatPeopleResults from './ChatPeopleResults';

type NewMessageSheetProps = {
  visible: boolean;
  /** Friends, whether or not a chat was started. */
  people: readonly ConversationEntry[];
  onSelect: (person: ConversationEntry) => void;
  /** Somebody who is not in people. */
  onOpenPerson: (userId: string) => void;
  onClose: () => void;
};

const nameOf = (person: ConversationEntry): string => `${person.firstName ?? ''} ${person.lastName ?? ''}`.trim() || person.userName || 'Member';

export default function NewMessageSheet(props: NewMessageSheetProps) {
  return props.visible ? <NewMessageContent {...props} /> : null;
}

function NewMessageContent({ people, onSelect, onOpenPerson, onClose }: NewMessageSheetProps) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const knownIds = new Set(people.map((person) => person.uid));
  const query = search.trim().toLocaleLowerCase().replace(/^@(?=.)/, '');
  const shown = people
    .filter((person) => !query || `${nameOf(person)} ${person.userName ?? ''}`.toLocaleLowerCase().includes(query))
    .sort((left, right) => nameOf(left).localeCompare(nameOf(right)));
  return (
    <PickerSheet visible title="New chat" onClose={onClose} isTall>
      <SheetSearch value={search} onChange={setSearch} placeholder="Name or @username" />
      <View style={{ flex: 1 }}>
        <FlashList
          data={shown}
          keyExtractor={(person) => person.uid}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <PickerRow
              role="button"
              label={nameOf(item)}
              detail={item.userName ? `@${item.userName}` : undefined}
              leading={<UserAvatar userId={item.uid} profileImage={item.profilePicture} firstName={item.firstName || item.userName} size={32} />}
              onPress={() => onSelect(item)}
            />
          )}
          ListFooterComponent={query ? <ChatPeopleResults search={search} knownIds={knownIds} isOnlyResult={shown.length === 0} onOpen={onOpenPerson} /> : null}
          ListEmptyComponent={query ? null : (
            <ChatListNotice
              Icon={UserPlus} title="No friends yet" message="Add friends to start a chat with them." actionLabel="Find friends"
              onAction={() => { onClose(); router.push('/profile/friends?tab=suggestions' as Href); }}
            />
          )}
        />
      </View>
    </PickerSheet>
  );
}
