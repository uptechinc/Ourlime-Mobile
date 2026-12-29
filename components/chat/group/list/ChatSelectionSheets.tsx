import { Eraser, LogOut } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ChatSelection } from '@/lib/messaging/chatList';
import MuteSheet from '../info/MuteSheet';

export type SelectionSheet = 'mute' | 'more' | 'clear' | 'leave' | 'addToList';

type ChatSelectionSheetsProps = {
  sheet: string | null;
  selection: ChatSelection;
  onOpen: (sheet: SelectionSheet) => void;
  onMute: (mutedUntil: number) => void;
  onClear: () => void;
  onLeave: () => void;
  onClose: () => void;
};

/** What a chosen action asks first: how long to mute, and whether clearing or leaving is really meant. */
export default function ChatSelectionSheets({ sheet, selection, onOpen, onMute, onClear, onLeave, onClose }: ChatSelectionSheetsProps) {
  const { colors } = useAppTheme();
  const { people, communityChats, leavableChats, standaloneChats } = selection;
  const canLeave = people === 0 && leavableChats > 0;
  // Announcements chosen with other groups stay.
  const leftGroups = leavableChats === 1 ? 'group' : `${leavableChats} groups`;
  const staysNote = standaloneChats === communityChats ? '' : 'You stay in the Community';
  const count = people + communityChats;
  const chats = count === 1 ? 'chat' : `${count} chats`;
  const groups = count === 1 ? 'group' : `${count} groups`;
  const onlyPeople = communityChats === 0;
  const clearMessage = onlyPeople
    ? 'The messages are removed for you on all your devices. The other person keeps theirs.'
    : `The messages are removed for you on all your devices. Other people keep theirs.${people > 0 ? ' Chats with one person also leave your list.' : ''}`;
  const confirm = (action: () => void): void => {
    onClose();
    action();
  };
  return (
    <>
      <MuteSheet visible={sheet === 'mute'} title={`Mute ${chats}`} onSelect={onMute} onClose={onClose} />
      <PickerSheet visible={sheet === 'more'} title={count === 1 ? 'Group' : people === 0 ? groups : chats} onClose={onClose}>
        <PickerRow role="button" label={`Clear ${chats}`} detail="Removes the messages for you" leading={<Eraser size={20} color={colors.icon} />} onPress={() => onOpen('clear')} />
        {canLeave ? <PickerRow role="button" label={`Leave ${leftGroups}`} detail={staysNote || undefined} leading={<LogOut size={20} color={colors.destructiveText} />} onPress={() => onOpen('leave')} /> : null}
      </PickerSheet>
      <CustomModal
        visible={sheet === 'clear'} type="danger" title={`${onlyPeople ? 'Delete' : 'Clear'} ${chats}?`} message={clearMessage}
        confirmText={onlyPeople ? 'Delete' : 'Clear'} cancelText="Cancel" onConfirm={() => confirm(onClear)} onClose={onClose}
      />
      <CustomModal
        visible={sheet === 'leave'} type="danger" title={`Leave ${leftGroups}?`} message={`You stop getting messages from ${leavableChats === 1 ? 'it, and it leaves' : 'them, and they leave'} your list.${staysNote ? ` ${staysNote}.` : ''}`}
        confirmText="Leave" cancelText="Cancel" onConfirm={() => confirm(onLeave)} onClose={onClose}
      />
    </>
  );
}
