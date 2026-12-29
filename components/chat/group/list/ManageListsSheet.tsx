import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { ListPlus, Pencil, Star, Trash2 } from 'lucide-react-native';
import { ProjectIconButton } from '@/components/projectManagement/ProjectUiParts';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ChatListsState } from '@/lib/hooks/useChatLists';
import { MAX_CHAT_LISTS } from '@/lib/messaging/chatLists';
import { FAVORITES_LIST_ID, type ChatList } from '@/lib/types/groupChat';
import SheetNote from '../info/SheetNote';
import ChatListNameForm from './ChatListNameForm';

type ManageListsSheetProps = { chatLists: ChatListsState; onClose: () => void };

/** The person's own lists: make, rename and delete them. Favorites always stays. Mount it only while open. */
export default function ManageListsSheet({ chatLists, onClose }: ManageListsSheetProps) {
  const { colors } = useAppTheme();
  const { lists, createList, renameList, removeList } = chatLists;
  /** The list that gets another name, or 'new'. */
  const [namedId, setNamedId] = useState('');
  const [leavingList, setLeavingList] = useState<ChatList | null>(null);
  return (
    <PickerSheet visible title="Lists" actionLabel="Done" onClose={onClose}>
      <SheetNote text="Only you see your lists. Hold a chat and choose List to add it." />
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0, flexShrink: 1 }}>
        {lists.map((list) => (namedId === list.id ? (
          <ChatListNameForm key={list.id} label="List name" saveLabel="Save" list={list} lists={lists} onCancel={() => setNamedId('')} onSave={(name) => { setNamedId(''); if (name !== list.name) void renameList(list.id, name); }} />
        ) : (
          <View key={list.id} style={styles.row}>
            <View style={styles.copy}>
              <Text numberOfLines={1} style={{ color: colors.text, fontSize: 16, fontWeight: '500' }}>{list.name}</Text>
              <Text style={{ color: colors.mutedText, fontSize: 13 }}>{list.chatIds.length === 1 ? '1 chat' : `${list.chatIds.length} chats`}</Text>
            </View>
            {list.id === FAVORITES_LIST_ID ? <View style={styles.star}><Star size={20} color={colors.icon} /></View> : (
              <>
                <ProjectIconButton accessibilityLabel={`Rename ${list.name}`} onPress={() => setNamedId(list.id)}><Pencil size={20} color={colors.icon} /></ProjectIconButton>
                <ProjectIconButton accessibilityLabel={`Delete ${list.name}`} onPress={() => setLeavingList(list)}><Trash2 size={20} color={colors.destructiveText} /></ProjectIconButton>
              </>
            )}
          </View>
        )))}
        {namedId === 'new' ? <ChatListNameForm label="New list" saveLabel="Create" lists={lists} onCancel={() => setNamedId('')} onSave={(name) => { setNamedId(''); void createList(name, []); }} />
          : lists.length < MAX_CHAT_LISTS ? <PickerRow role="button" label="New list" leading={<ListPlus size={20} color={colors.accentText} />} onPress={() => setNamedId('new')} />
            : <SheetNote text={`You can have ${MAX_CHAT_LISTS} lists.`} />}
      </ScrollView>
      <CustomModal
        visible={leavingList !== null} type="danger" title={`Delete ${leavingList?.name ?? 'list'}?`} message="Only the list goes. The chats in it stay." confirmText="Delete" cancelText="Cancel"
        onConfirm={() => { if (leavingList) void removeList(leavingList.id); setLeavingList(null); }} onClose={() => setLeavingList(null)}
      />
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 4, paddingLeft: 16, paddingRight: 8 },
  copy: { flex: 1, minWidth: 0 },
  star: { width: 44, alignItems: 'center' },
});
