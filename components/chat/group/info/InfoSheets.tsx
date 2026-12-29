import { useMemo } from 'react';
import { Eraser, LogOut, Trash2 } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useGroupChatMembers, useGroupChatRows } from '@/lib/hooks/useGroupChat';
import type { GroupChatInfoState } from '@/lib/hooks/useGroupChatInfo';
import type { useSheets } from '@/lib/hooks/useSheets';
import type { GroupChat } from '@/lib/types/groupChat';
import InviteLinkSheet from '../invite/InviteLinkSheet';
import PeoplePickerSheet from '../invite/PeoplePickerSheet';
import EditChatSheet from './EditChatSheet';
import type { InfoSheet } from './InfoHeader';
import MuteSheet from './MuteSheet';
import RequestsSheet from './RequestsSheet';

type InfoSheetsProps = {
  info: GroupChatInfoState;
  chat: GroupChat;
  viewerId: string;
  sheets: ReturnType<typeof useSheets<InfoSheet>>;
  onRequestsClosed: () => void;
};

/** The sheets and questions of chat info. */
export default function InfoSheets({ info, chat, viewerId, sheets, onRequestsClosed }: InfoSheetsProps) {
  const { colors } = useAppTheme();
  const { sheet, openSheet, closeSheet } = sheets;
  const { rows } = useGroupChatRows();
  // Everyone in the Community is in its Announcements chat, so they are offered first.
  const announcementsChatId = rows.find((row) => row.communityId === chat.communityId && row.kind === 'announcements')?.chatId ?? '';
  const { members: communityMembers } = useGroupChatMembers(sheet === 'people' ? announcementsChatId : '');
  const memberIds = useMemo(() => new Set(info.members.map((member) => member.userId)), [info.members]);
  const confirm = (action: () => Promise<void>): void => {
    closeSheet();
    void action();
  };
  return (
    <>
      <EditChatSheet visible={sheet === 'edit'} chat={chat} onSave={info.saveSettings} onClose={closeSheet} />
      <PeoplePickerSheet
        visible={sheet === 'people'} title={`Add people to ${chat.name}`} actionLabel="Add" first={communityMembers} outsideNote={announcementsChatId ? 'Not in the Community yet' : undefined}
        alreadyIn={memberIds} alreadyInNote="Already in this group" viewerId={viewerId} onSubmit={(people) => void info.addPeople(people)} onClose={closeSheet}
      />
      <InviteLinkSheet visible={sheet === 'invite'} communityId={chat.communityId} chatId={chat.id} name={`${chat.name} in ${chat.communityTitle}`} onClose={closeSheet} />
      <MuteSheet visible={sheet === 'mute'} onSelect={(mutedUntil) => void info.mute(mutedUntil)} onClose={closeSheet} />
      <RequestsSheet visible={sheet === 'requests'} chatId={chat.id} chatName={chat.name} onClose={() => { closeSheet(); onRequestsClosed(); }} />
      <PickerSheet visible={sheet === 'more'} title={chat.name} onClose={closeSheet}>
        <PickerRow role="button" label="Clear chat" detail="Removes the messages for you" leading={<Eraser size={20} color={colors.icon} />} onPress={() => openSheet('clear')} />
        <PickerRow role="button" label="Leave group" detail="You stay in the Community" leading={<LogOut size={20} color={colors.destructiveText} />} onPress={() => openSheet('leave')} />
        {info.isAdmin && chat.kind === 'group' ? <PickerRow role="button" label="Delete group" detail="For everyone" leading={<Trash2 size={20} color={colors.destructiveText} />} onPress={() => openSheet('delete')} /> : null}
      </PickerSheet>
      <CustomModal
        visible={sheet === 'clear'} type="danger" title="Clear this chat?" message="The messages are removed for you on all your devices. Other people keep theirs."
        confirmText="Clear" cancelText="Cancel" onConfirm={() => confirm(info.clearChat)} onClose={closeSheet}
      />
      <CustomModal
        visible={sheet === 'leave'} type="danger" title={`Leave ${chat.name}?`} message="You stop getting its messages, and it leaves your list. You stay in the Community."
        confirmText="Leave" cancelText="Cancel" onConfirm={() => confirm(info.leave)} onClose={closeSheet}
      />
      <CustomModal
        visible={sheet === 'delete'} type="danger" title={`Delete ${chat.name}?`} message="The group and all its messages are deleted for everyone. This cannot be undone."
        confirmText="Delete" cancelText="Cancel" onConfirm={() => confirm(info.deleteChat)} onClose={closeSheet}
      />
    </>
  );
}
