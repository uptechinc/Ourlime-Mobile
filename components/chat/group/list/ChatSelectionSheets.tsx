import { Eraser, LogOut } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ChatSelection } from '@/lib/messaging/chatList';
import MuteSheet from '../info/MuteSheet';

export type SelectionSheet = 'mute' | 'more' | 'clear' | 'leave';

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
  const { people, communityChats } = selection;
  const count = people + communityChats;
  const chats = count === 1 ? 'chat' : `${count} chats`;
  // Only things inside a Community can be left.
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
        {people === 0 ? <PickerRow role="button" label={`Leave ${groups}`} detail="You stay in the Community" leading={<LogOut size={20} color={colors.destructiveText} />} onPress={() => onOpen('leave')} /> : null}
      </PickerSheet>
      <CustomModal
        visible={sheet === 'clear'} type="danger" title={`${onlyPeople ? 'Delete' : 'Clear'} ${chats}?`} message={clearMessage}
        confirmText={onlyPeople ? 'Delete' : 'Clear'} cancelText="Cancel" onConfirm={() => confirm(onClear)} onClose={onClose}
      />
      <CustomModal
        visible={sheet === 'leave'} type="danger" title={`Leave ${groups}?`} message="You stop getting messages from it, and it leaves your list. You stay in the Community."
        confirmText="Leave" cancelText="Cancel" onConfirm={() => confirm(onLeave)} onClose={onClose}
      />
    </>
  );
}
