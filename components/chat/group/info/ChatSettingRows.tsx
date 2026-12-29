import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { ChevronRight, Settings } from 'lucide-react-native';
import { WorkspaceToggle } from '@/components/communities/workspace/WorkspaceParts';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import CustomModal from '@/components/ui/CustomModal';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useGroupChatHome } from '@/lib/hooks/useGroupChatHome';
import { useSheets } from '@/lib/hooks/useSheets';
import { disappearLabel, labelOf, VISIBILITY_CHOICES, WHO_CHOICES } from '@/lib/messaging/groupChatText';
import { DISAPPEAR_OPTIONS, type GroupChat, type GroupChatSettingsInput } from '@/lib/types/groupChat';
import SheetNote from './SheetNote';

type WhoField = 'whoCanSend' | 'whoCanEdit' | 'whoCanAdd' | 'whoCanInvite';

const WHO_LABELS: { [field in WhoField]: string } = {
  whoCanSend: 'Who can send messages',
  whoCanEdit: 'Who can edit and pin',
  whoCanAdd: 'Who can add people',
  whoCanInvite: 'Who can share the invite link',
};

type ChatSettingRowsProps = { chat: GroupChat; onChange: (changes: GroupChatSettingsInput) => void };

/** The choices that matter most, in a few words. */
const describeSettings = (chat: GroupChat): string => {
  const sending = chat.whoCanSend === 'admins' ? 'admins send' : 'everyone can send';
  if (chat.kind === 'announcements') return 'Admins send';
  if (chat.kind === 'general' || chat.isStandalone) return `${sending.charAt(0).toUpperCase()}${sending.slice(1)}`;
  if (chat.isForEveryone) return `Whole Community, ${sending}`;
  return `${{ open: 'Open to join', request: 'Ask to join', hidden: 'Hidden' }[chat.visibility]}, ${sending}`;
};

/** One row for who may do what in a chat, for its admins. Announcements and General keep what belongs to them. */
export default function ChatSettingRows({ chat, onChange }: ChatSettingRowsProps) {
  const { colors } = useAppTheme();
  const { sheet, openSheet, closeSheet } = useSheets<WhoField | 'visibility' | 'everyone' | 'disappear'>();
  const [isOpen, setIsOpen] = useState(false);
  const isGroup = chat.kind === 'group';
  // A group admin who is not Community staff may turn it off, not on.
  const canIncludeEveryone = useGroupChatHome(isGroup ? chat.communityId : '')?.canCreate === true;
  const arrow = <ChevronRight size={20} color={colors.mutedText} />;
  const fields: WhoField[] = chat.kind === 'announcements' ? ['whoCanEdit'] : ['whoCanSend', 'whoCanEdit', 'whoCanAdd', 'whoCanInvite'];
  const change = (changes: GroupChatSettingsInput): void => {
    closeSheet();
    onChange(changes);
  };
  return (
    <>
      <PickerRow role="button" label="Group settings" detail={describeSettings(chat)} leading={<Settings size={20} color={colors.icon} />} trailing={arrow} onPress={() => setIsOpen(true)} />
      <PickerSheet visible={isOpen} title="Group settings" onClose={() => { closeSheet(); setIsOpen(false); }}>
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }}>
        {isGroup && !chat.isStandalone && (canIncludeEveryone || chat.isForEveryone) ? (
          <View style={{ paddingHorizontal: 16 }}>
            <WorkspaceToggle label="Include everyone" value={chat.isForEveryone} onValueChange={(isOn) => (isOn ? openSheet('everyone') : onChange({ isForEveryone: false }))} />
          </View>
        ) : null}
        {isGroup && !chat.isForEveryone && !chat.isStandalone ? <PickerRow role="button" label="Who can join" detail={labelOf(VISIBILITY_CHOICES, chat.visibility)} trailing={arrow} onPress={() => openSheet('visibility')} /> : null}
        {fields.map((field) => <PickerRow key={field} role="button" label={WHO_LABELS[field]} detail={labelOf(WHO_CHOICES, chat[field])} trailing={arrow} onPress={() => openSheet(field)} />)}
        <PickerRow role="button" label="Disappearing messages" detail={disappearLabel(chat.disappearAfterMs)} trailing={arrow} onPress={() => openSheet('disappear')} />
        <View style={{ paddingHorizontal: 16 }}>
          {chat.kind === 'announcements' ? null : <WorkspaceToggle label="New members see earlier messages" description="When off, people start with an empty chat" value={chat.newMembersSeeHistory} onValueChange={(newMembersSeeHistory) => onChange({ newMembersSeeHistory })} />}
          <WorkspaceToggle label="Hide the member list" description="People who are not admins only see the admins" value={chat.hidesMembers} onValueChange={(hidesMembers) => onChange({ hidesMembers })} />
        </View>
        </ScrollView>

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
        <PickerSheet visible={sheet === 'disappear'} title="Delete new messages after" onClose={closeSheet}>
          <SheetNote text="Messages that are already here stay." />
          {DISAPPEAR_OPTIONS.map((durationMs) => (
            <PickerRow key={durationMs} label={disappearLabel(durationMs)} isSelected={chat.disappearAfterMs === durationMs} onPress={() => change({ disappearAfterMs: durationMs })} />
          ))}
        </PickerSheet>
        <CustomModal
          visible={sheet === 'everyone'} title="Include everyone?" message={`Everyone in ${chat.communityTitle || 'the Community'} is added and can read all earlier messages. So is anyone who joins later. People who left or were removed stay out.`}
          confirmText="Include" cancelText="Cancel" onConfirm={() => change({ isForEveryone: true })} onClose={closeSheet}
        />
      </PickerSheet>
    </>
  );
}
