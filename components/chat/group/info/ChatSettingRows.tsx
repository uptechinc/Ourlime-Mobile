import { useState } from 'react';
import { ChevronRight, Settings } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useSheets } from '@/lib/hooks/useSheets';
import { labelOf, VISIBILITY_CHOICES, WHO_CHOICES } from '@/lib/messaging/groupChatText';
import type { GroupChat, GroupChatSettingsInput } from '@/lib/types/groupChat';

type WhoField = 'whoCanSend' | 'whoCanEdit' | 'whoCanAdd';

const WHO_LABELS: { [field in WhoField]: string } = {
  whoCanSend: 'Who can send messages',
  whoCanEdit: 'Who can edit and pin',
  whoCanAdd: 'Who can add people',
};

type ChatSettingRowsProps = { chat: GroupChat; onChange: (changes: GroupChatSettingsInput) => void };

/** The choices that matter most, in a few words. */
const describeSettings = (chat: GroupChat): string => {
  const sending = chat.whoCanSend === 'admins' ? 'admins send' : 'everyone can send';
  if (chat.kind === 'announcements') return 'Admins send';
  if (chat.kind === 'general') return `${sending.charAt(0).toUpperCase()}${sending.slice(1)}`;
  return `${{ open: 'Open to join', request: 'Ask to join', hidden: 'Hidden' }[chat.visibility]}, ${sending}`;
};

/** One row for who may do what in a chat, for its admins. Announcements and General keep what belongs to them. */
export default function ChatSettingRows({ chat, onChange }: ChatSettingRowsProps) {
  const { colors } = useAppTheme();
  const { sheet, openSheet, closeSheet } = useSheets<WhoField | 'visibility'>();
  const [isOpen, setIsOpen] = useState(false);
  const arrow = <ChevronRight size={20} color={colors.mutedText} />;
  const fields: WhoField[] = chat.kind === 'announcements' ? ['whoCanEdit'] : ['whoCanSend', 'whoCanEdit', 'whoCanAdd'];
  const change = (changes: GroupChatSettingsInput): void => {
    closeSheet();
    onChange(changes);
  };
  return (
    <>
      <PickerRow role="button" label="Chat settings" detail={describeSettings(chat)} leading={<Settings size={20} color={colors.icon} />} trailing={arrow} onPress={() => setIsOpen(true)} />
      <PickerSheet visible={isOpen} title="Chat settings" onClose={() => { closeSheet(); setIsOpen(false); }}>
        {chat.kind === 'group' ? <PickerRow role="button" label="Who can join" detail={labelOf(VISIBILITY_CHOICES, chat.visibility)} trailing={arrow} onPress={() => openSheet('visibility')} /> : null}
        {fields.map((field) => <PickerRow key={field} role="button" label={WHO_LABELS[field]} detail={labelOf(WHO_CHOICES, chat[field])} trailing={arrow} onPress={() => openSheet(field)} />)}

        <PickerSheet visible={sheet === 'visibility'} title="Who can join" onClose={closeSheet}>
          {VISIBILITY_CHOICES.map((choice) => (
            <PickerRow key={choice.value} label={choice.label} detail={choice.detail} isSelected={chat.visibility === choice.value} onPress={() => change({ visibility: choice.value })} />
          ))}
        </PickerSheet>
        {fields.map((field) => (
          <PickerSheet key={field} visible={sheet === field} title={WHO_LABELS[field]} onClose={closeSheet}>
            {WHO_CHOICES.map((choice) => (
              <PickerRow key={choice.value} label={choice.label} isSelected={chat[field] === choice.value} onPress={() => change({ [field]: choice.value })} />
            ))}
          </PickerSheet>
        ))}
      </PickerSheet>
    </>
  );
}
