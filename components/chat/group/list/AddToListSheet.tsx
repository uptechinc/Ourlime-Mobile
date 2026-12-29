import { useState } from 'react';
import { ScrollView } from 'react-native';
import { ListPlus } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ChatListsState } from '@/lib/hooks/useChatLists';
import { MAX_CHAT_LISTS } from '@/lib/messaging/chatLists';
import ChatListNameForm from './ChatListNameForm';

type AddToListSheetProps = { chatLists: ChatListsState; chatIds: string[]; onClose: () => void };

const countOf = (count: number): string => (count === 1 ? '1 chat' : `${count} chats`);

/** Puts the chosen chats in the person's own lists, or takes them out. Mount it only while open. */
export default function AddToListSheet({ chatLists, chatIds, onClose }: AddToListSheetProps) {
  const { colors } = useAppTheme();
  const { lists, setChats, createList } = chatLists;
  const [isNaming, setIsNaming] = useState(false);
  return (
    <PickerSheet visible title={chatIds.length === 1 ? 'Add to list' : `Add ${chatIds.length} chats to list`} actionLabel="Done" onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 1 }}>
        {lists.map((list) => {
          const isIn = chatIds.length > 0 && chatIds.every((chatId) => list.chatIds.includes(chatId));
          return <PickerRow key={list.id} role="checkbox" label={list.name} detail={countOf(list.chatIds.length)} isSelected={isIn} onPress={() => void setChats(list, chatIds, !isIn)} />;
        })}
        {isNaming ? <ChatListNameForm label="New list" saveLabel="Create" lists={lists} onCancel={() => setIsNaming(false)} onSave={(name) => { setIsNaming(false); void createList(name, chatIds); }} />
          : lists.length < MAX_CHAT_LISTS ? <PickerRow role="button" label="New list" leading={<ListPlus size={20} color={colors.accentText} />} onPress={() => setIsNaming(true)} /> : null}
      </ScrollView>
    </PickerSheet>
  );
}
