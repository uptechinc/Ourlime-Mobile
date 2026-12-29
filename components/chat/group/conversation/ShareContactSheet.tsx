import { useState } from 'react';
import { View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import SheetNote from '@/components/chat/group/info/SheetNote';
import SheetSearch from '@/components/chat/group/info/SheetSearch';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import UserAvatar from '@/components/ui/UserAvatar';
import { usePickablePeople } from '@/lib/hooks/usePickablePeople';
import type { GroupChatPerson } from '@/lib/types/groupChat';

type ShareContactSheetProps = { onSend: (person: GroupChatPerson) => void; onClose: () => void };

const NOBODY: readonly GroupChatPerson[] = [];

/** Sending somebody's Ourlime profile: friends at once, anyone by searching. */
export default function ShareContactSheet({ onSend, onClose }: ShareContactSheetProps) {
  const [text, setText] = useState('');
  const { people, isLoading, isSearching } = usePickablePeople(NOBODY, text);
  return (
    <PickerSheet visible isTall title="Share a contact" onClose={onClose}>
      <SheetSearch value={text} onChange={setText} placeholder="Search by name or username" />
      <View style={{ flex: 1 }}>
        <FlashList
          data={people}
          keyExtractor={(person) => person.userId}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <PickerRow
              role="button" label={item.name} detail={item.userName ? `@${item.userName}` : undefined}
              leading={<UserAvatar userId={item.userId} profileImage={item.profileImage} firstName={item.name} size={32} />}
              onPress={() => { onClose(); onSend(item); }}
            />
          )}
          ListEmptyComponent={<SheetNote text={isLoading ? 'Loading people…' : isSearching ? 'Searching Ourlime…' : text.trim() ? 'Nobody matches.' : 'Search for people by name or username.'} />}
        />
      </View>
    </PickerSheet>
  );
}
