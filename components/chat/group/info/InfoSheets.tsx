import { useEffect, useMemo } from 'react';
import { ActivityIndicator, ScrollView } from 'react-native';
import { openBrowserAsync } from 'expo-web-browser';
import { toast } from 'sonner-native';
import { Copy, Download, Eraser, Flag, FolderInput, FolderOutput, Import, LogOut, RotateCcw, Trash2 } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import CustomModal from '@/components/ui/CustomModal';
import { OURLIME_SITE_URL } from '@/lib/constants/site';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { afterModalClose } from '@/lib/utils/afterModalClose';
import { useGroupChatMembers, useGroupChatRows } from '@/lib/hooks/useGroupChat';
import { useGroupChatExport } from '@/lib/hooks/useGroupChatExport';
import type { GroupChatInfoState } from '@/lib/hooks/useGroupChatInfo';
import type { useSheets } from '@/lib/hooks/useSheets';
import { canLeaveGroupChat, similarGroupPlace } from '@/lib/messaging/groupChatText';
import { groupChatPath, type GroupChat, type GroupChatPerson } from '@/lib/types/groupChat';
import CreateGroupChatSheet from '../community/CreateGroupChatSheet';
import CreateStandaloneGroupSheet from '../community/CreateStandaloneGroupSheet';
import LinkGroupSheet from '../community/LinkGroupSheet';
import InviteLinkSheet from '../invite/InviteLinkSheet';
import PeoplePickerSheet from '../invite/PeoplePickerSheet';
import EditChatSheet from './EditChatSheet';
import type { InfoSheet } from './InfoHeader';
import MemberChangesSheet from './MemberChangesSheet';
import MuteSheet from './MuteSheet';
import MyTagSheet from './MyTagSheet';
import NotifySheet from './NotifySheet';
import RemovePeopleSheet from './RemovePeopleSheet';
import ReportGroupSheet from './ReportGroupSheet';
import RequestsSheet from './RequestsSheet';
import SheetNote from './SheetNote';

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
  const announcementsChatId = !chat.communityId ? '' : rows.find((row) => row.communityId === chat.communityId && row.kind === 'announcements')?.chatId ?? '';
  const { members: communityMembers } = useGroupChatMembers(sheet === 'people' ? announcementsChatId : '');
  const { home, hasHomeFailed, reloadHome } = info;
  const similarPlace = similarGroupPlace(chat.communityId, home);
  const { readCount, exportChat } = useGroupChatExport(chat.id, viewerId, chat.name, info.row?.clearedAt ?? 0);
  const isStaff = home?.canManage === true || home?.viewerRole === 'moderator';
  const canMove = chat.kind === 'group' && info.isAdmin && (!chat.isForEveryone || home?.canManage === true);
  // The same people as on the website, which reads the export file.
  const canImport = home?.canManage === true || (chat.isStandalone && info.isAdmin);
  const openImportOnWebsite = (): void => {
    closeSheet();
    afterModalClose(() => {
      void openBrowserAsync(`${OURLIME_SITE_URL}${groupChatPath(chat.communityId, chat.id)}`).catch((error: unknown) => {
        console.error('[InfoSheets.openImportOnWebsite] Error:', error instanceof Error ? error.message : 'browser failed');
        toast.error('The website could not be opened. Go to ourlime.com in your browser.');
      });
    });
  };
  const samePeople = useMemo((): GroupChatPerson[] => info.members.filter((member) => member.userId !== viewerId).map(({ userId, name, userName, profileImage }) => ({ userId, name, userName, profileImage })), [info.members, viewerId]);
  const memberIds = useMemo(() => new Set(info.members.map((member) => member.userId)), [info.members]);
  // Whether the new group goes in the Community is known only once that is loaded; then its form opens.
  useEffect(() => {
    if (sheet === 'similarWait' && similarPlace) openSheet('similar');
  }, [openSheet, sheet, similarPlace]);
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
      <InviteLinkSheet visible={sheet === 'invite'} communityId={chat.communityId} chatId={chat.id} name={chat.communityId ? `${chat.name} in ${chat.communityTitle}` : chat.name} canReset={info.isAdmin} onlyForCommunity={chat.communityId && home && !isStaff ? chat.communityTitle : undefined} onClose={closeSheet} />
      <MuteSheet visible={sheet === 'mute'} onSelect={(mutedUntil) => void info.mute(mutedUntil)} onClose={closeSheet} />
      <RequestsSheet visible={sheet === 'requests'} chatId={chat.id} chatName={chat.name} onClose={() => { closeSheet(); onRequestsClosed(); }} />
      <NotifySheet visible={sheet === 'notify'} notifyFor={info.notifyFor} isMuted={info.isMuted} onChoose={(notifyFor) => { closeSheet(); void info.setNotifyFor(notifyFor); }} onMute={() => openSheet('mute')} onClose={closeSheet} />
      {sheet === 'changes' ? <MemberChangesSheet chatId={chat.id} clearedAt={info.row?.clearedAt ?? 0} onClose={closeSheet} /> : null}
      {sheet === 'removePeople' ? <RemovePeopleSheet info={info} chat={chat} viewerId={viewerId} onClose={closeSheet} /> : null}
      {sheet === 'tag' ? <MyTagSheet tag={info.myTag} onSave={info.setMyTag} onClose={closeSheet} /> : null}
      {sheet === 'report' ? <ReportGroupSheet chatId={chat.id} name={chat.name} onClose={closeSheet} /> : null}
      {sheet === 'link' ? <LinkGroupSheet source={{ kind: 'group', chatId: chat.id, name: chat.name, communityId: chat.communityId }} onClose={closeSheet} /> : null}
      {similarPlace === 'community' ? (
        <CreateGroupChatSheet visible={sheet === 'similar'} communityId={chat.communityId} communityTitle={chat.communityTitle} announcementsChatId={announcementsChatId} viewerId={viewerId} initialPeople={samePeople} onClose={closeSheet} />
      ) : similarPlace === 'standalone' && sheet === 'similar' ? <CreateStandaloneGroupSheet viewerId={viewerId} initialPeople={samePeople} onClose={closeSheet} /> : null}
      <PickerSheet visible={sheet === 'similarWait'} title="New group with the same people" onClose={closeSheet}>
        {hasHomeFailed ? (
          <>
            <SheetNote text={`Could not load ${chat.communityTitle || 'the Community'}.`} />
            <PickerRow role="button" label="Try again" leading={<RotateCcw size={20} color={colors.icon} />} onPress={reloadHome} />
          </>
        ) : <ActivityIndicator accessibilityLabel="Loading the Community" color={colors.accent} style={{ paddingVertical: 24 }} />}
      </PickerSheet>
      <PickerSheet visible={sheet === 'more'} title={chat.name} onClose={closeSheet}>
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }}>
        {chat.kind === 'group' && info.canSeeMembers && samePeople.length > 0 ? <PickerRow role="button" label="New group with the same people" leading={<Copy size={20} color={colors.icon} />} onPress={() => openSheet(similarPlace ? 'similar' : 'similarWait')} /> : null}
        {canMove ? <PickerRow role="button" label={chat.communityId ? 'Move to another Community' : 'Put in a Community'} leading={<FolderInput size={20} color={colors.icon} />} onPress={() => openSheet('link')} /> : null}
        {canMove && chat.communityId ? <PickerRow role="button" label="Take out of the Community" leading={<FolderOutput size={20} color={colors.icon} />} onPress={() => openSheet('unlink')} /> : null}
        {canImport ? <PickerRow role="button" label="Import from WhatsApp" detail="On the Ourlime website" leading={<Import size={20} color={colors.icon} />} onPress={() => openSheet('import')} /> : null}
        <PickerRow role="button" label="Export chat" detail={readCount === null ? 'As a text file' : `Reading, ${readCount.toLocaleString()} messages so far`} leading={readCount === null ? <Download size={20} color={colors.icon} /> : <ActivityIndicator color={colors.accent} />} isDisabled={readCount !== null} onPress={() => void exportChat()} />
        <PickerRow role="button" label="Clear chat" detail="Removes the messages for you" leading={<Eraser size={20} color={colors.icon} />} onPress={() => openSheet('clear')} />
        <PickerRow role="button" label="Report group" leading={<Flag size={20} color={colors.icon} />} onPress={() => openSheet('report')} />
        {canLeaveGroupChat(chat.kind) ? <PickerRow role="button" label="Leave group" detail={chat.communityId ? 'You stay in the Community' : undefined} leading={<LogOut size={20} color={colors.destructiveText} />} onPress={() => openSheet('leave')} /> : null}
        {info.isAdmin && chat.kind === 'group' ? <PickerRow role="button" label="Delete group" detail="For everyone" leading={<Trash2 size={20} color={colors.destructiveText} />} onPress={() => openSheet('delete')} /> : null}
        </ScrollView>
      </PickerSheet>
      <CustomModal
        visible={sheet === 'import'} title="Import from WhatsApp"
        message={`Importing is done on the Ourlime website. Export the chat from WhatsApp first. Then open ${chat.name} on ourlime.com, open Group info and choose Import from WhatsApp.`}
        confirmText="Open website" cancelText="Cancel" onConfirm={openImportOnWebsite} onClose={closeSheet}
      />
      <CustomModal
        visible={sheet === 'clear'} type="danger" title="Clear this chat?" message="The messages are removed for you on all your devices. Other people keep theirs."
        confirmText="Clear" cancelText="Cancel" onConfirm={() => confirm(info.clearChat)} onClose={closeSheet}
      />
      <CustomModal
        visible={sheet === 'leave'} type="danger" title={`Leave ${chat.name}?`} message={`You stop getting its messages, and it leaves your list. The others see that you left.${chat.communityId ? ' You stay in the Community.' : ''}`}
        confirmText="Leave" cancelText="Cancel" onConfirm={() => confirm(info.leave)} onClose={closeSheet}
      />
      <CustomModal
        visible={sheet === 'unlink'} type="warning" title={`Take ${chat.name} out of ${chat.communityTitle}?`} message="The group carries on with the same people and messages. The Community no longer sees it, and only people who are added or have the link can join."
        confirmText="Take out" cancelText="Cancel" onConfirm={() => confirm(info.unlink)} onClose={closeSheet}
      />
      <CustomModal
        visible={sheet === 'delete'} type="danger" title={`Delete ${chat.name}?`} message="The group and all its messages are deleted for everyone. This cannot be undone."
        confirmText="Delete" cancelText="Cancel" onConfirm={() => confirm(info.deleteChat)} onClose={closeSheet}
      />
    </>
  );
}
