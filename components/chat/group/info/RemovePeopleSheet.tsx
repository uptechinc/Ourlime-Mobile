import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { UsersRound } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import CustomModal from '@/components/ui/CustomModal';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GroupChatInfoState } from '@/lib/hooks/useGroupChatInfo';
import { peopleCount } from '@/lib/messaging/groupChatText';
import { memberRoleLabel } from '@/lib/messaging/groupMembers';
import type { GroupChat } from '@/lib/types/groupChat';
import SheetNote from './SheetNote';
import SheetSearch from './SheetSearch';

type RemovePeopleSheetProps = { info: GroupChatInfoState; chat: GroupChat; viewerId: string; onClose: () => void };

/** Taking several people out of a group at once. Mount it only while it is open. */
export default function RemovePeopleSheet({ info, chat, viewerId, onClose }: RemovePeopleSheetProps) {
  const { colors } = useAppTheme();
  const [text, setText] = useState('');
  const [chosenIds, setChosenIds] = useState<ReadonlySet<string>>(new Set());
  const [isAsking, setIsAsking] = useState(false);
  const { members, removable, home } = info;
  const query = text.trim().replace(/^@/, '').toLocaleLowerCase();
  const shown = useMemo(() => members.filter((member) => member.userId !== viewerId && `${member.name} ${member.userName}`.toLocaleLowerCase().includes(query)), [members, query, viewerId]);
  const removableIds = useMemo(() => new Set(removable.map((member) => member.userId)), [removable]);
  // Whoever left while the sheet was open no longer counts.
  const chosen = removable.filter((member) => chosenIds.has(member.userId));
  const isEveryoneChosen = removable.length > 0 && chosen.length === removable.length;

  const toggle = (userId: string): void => setChosenIds((current) => {
    const next = new Set(current);
    if (!next.delete(userId)) next.add(userId);
    return next;
  });
  const remove = (): void => {
    setIsAsking(false);
    onClose();
    void info.removePeople(chosen);
  };
  const action = chosen.length > 0 ? `Remove ${chosen.length}` : 'Remove';

  return (
    <PickerSheet visible isTall title="Remove people" actionLabel={action} isActionDisabled={chosen.length === 0} onAction={() => setIsAsking(true)} onClose={onClose}>
      <SheetSearch value={text} onChange={setText} placeholder="Search by name or username" />
      <View style={{ flex: 1 }}>
        <FlashList
          data={shown}
          extraData={[chosenIds, removableIds, home, colors]}
          keyExtractor={(member) => member.userId}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <PickerRow
              role="checkbox"
              label={item.name}
              detail={memberRoleLabel(item.userId, item.role, home) || (item.userName ? `@${item.userName}` : undefined)}
              leading={<UserAvatar userId={item.userId} profileImage={item.profileImage} firstName={item.name} size={32} />}
              isSelected={chosenIds.has(item.userId) && removableIds.has(item.userId)}
              isDisabled={!removableIds.has(item.userId)}
              onPress={() => toggle(item.userId)}
            />
          )}
          ListHeaderComponent={!query && removable.length > 1 ? (
            <PickerRow
              role="checkbox" label="Select all" detail={peopleCount(removable.length)} leading={<UsersRound size={20} color={colors.accentText} />} isSelected={isEveryoneChosen}
              onPress={() => setChosenIds(isEveryoneChosen ? new Set() : new Set(removableIds))}
            />
          ) : null}
          ListEmptyComponent={<SheetNote text={info.isLoadingMembers ? 'Loading people…' : query ? 'Nobody matches.' : 'Nobody else is in this group.'} />}
        />
      </View>
      <CustomModal
        visible={isAsking} type="danger" title={chosen.length === 1 ? `Remove ${chosen[0].name}?` : `Remove ${peopleCount(chosen.length)}?`}
        message={`They stop getting messages from this group${chat.isForEveryone ? ' and are not added back automatically' : ''}.${chat.communityId ? ' They stay in the Community.' : ''}`}
        confirmText={action} cancelText="Cancel" onConfirm={remove} onClose={() => setIsAsking(false)}
      />
    </PickerSheet>
  );
}
