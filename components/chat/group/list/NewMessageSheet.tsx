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
import SheetNote from '../info/SheetNote';
import ChatListNotice from './ChatListNotice';

type NewMessageSheetProps = {
  visible: boolean;
  /** Friends, whether or not a chat was started. */
  people: readonly ConversationEntry[];
  onSelect: (person: ConversationEntry) => void;
  onClose: () => void;
};

const nameOf = (person: ConversationEntry): string => `${person.firstName ?? ''} ${person.lastName ?? ''}`.trim() || person.userName || 'Member';

export default function NewMessageSheet(props: NewMessageSheetProps) {
  return props.visible ? <NewMessageContent {...props} /> : null;
}

function NewMessageContent({ people, onSelect, onClose }: NewMessageSheetProps) {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const query = search.trim().toLocaleLowerCase();
  const shown = people
    .filter((person) => !query || `${nameOf(person)} ${person.userName ?? ''}`.toLocaleLowerCase().includes(query))
    .sort((left, right) => nameOf(left).localeCompare(nameOf(right)));
  return (
    <PickerSheet visible title="New chat" onClose={onClose} isTall>
      {people.length > 0 ? <SheetSearch value={search} onChange={setSearch} placeholder="Search friends" /> : null}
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
          ListEmptyComponent={query ? <SheetNote text="No friend matches." /> : (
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
