import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { UsersRound, X } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { usePickablePeople } from '@/lib/hooks/usePickablePeople';
import type { GroupChatPerson } from '@/lib/types/groupChat';
import SheetNote from '../info/SheetNote';
import SheetSearch from '../info/SheetSearch';

type PeoplePickerSheetProps = {
  visible: boolean;
  title: string;
  /** Says what happens, for example "Add". The number chosen is added to it. */
  actionLabel: string;
  /** Listed before friends, for example the Community's members. */
  first?: readonly GroupChatPerson[];
  /** Shown under anyone who is not in `first`. */
  outsideNote?: string;
  /** Already in the chat or Community: listed, but not choosable. */
  alreadyIn?: ReadonlySet<string>;
  alreadyInNote?: string;
  /** Chosen earlier, so reopening the sheet keeps them. */
  initial?: readonly GroupChatPerson[];
  viewerId: string;
  onSubmit: (people: GroupChatPerson[]) => void;
  onClose: () => void;
};

const NOBODY: readonly GroupChatPerson[] = [];
const NO_IDS: ReadonlySet<string> = new Set();

/** Choosing several people: friends at once, anyone on Ourlime by searching. Mounted only while open. */
export default function PeoplePickerSheet(props: PeoplePickerSheetProps) {
  return props.visible ? <PeoplePickerContent {...props} /> : null;
}

function PeoplePickerContent({ title, actionLabel, first = NOBODY, outsideNote, alreadyIn = NO_IDS, alreadyInNote = 'Already added', initial = NOBODY, viewerId, onSubmit, onClose }: PeoplePickerSheetProps) {
  const { colors } = useAppTheme();
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<GroupChatPerson[]>(() => [...initial]);
  const { people, isLoading, isSearching } = usePickablePeople(first, text);
  const shown = useMemo(() => people.filter((person) => person.userId !== viewerId), [people, viewerId]);
  const chosenIds = useMemo(() => new Set(chosen.map((person) => person.userId)), [chosen]);
  const insideIds = useMemo(() => new Set(first.map((person) => person.userId)), [first]);

  /** Of the people offered first, such as the Community's: everyone who can still be added. */
  const addable = useMemo(() => first.filter((person) => person.userId !== viewerId && !alreadyIn.has(person.userId)), [alreadyIn, first, viewerId]);
  const canSelectEveryone = !text.trim() && addable.length > 1 && addable.some((person) => !chosenIds.has(person.userId));

  const toggle = (person: GroupChatPerson): void => {
    setChosen((current) => (current.some((entry) => entry.userId === person.userId) ? current.filter((entry) => entry.userId !== person.userId) : [...current, person]));
    // Ready for the next name.
    setText('');
  };
  const selectEveryone = (): void => setChosen((current) => [...current, ...addable.filter((person) => !current.some((entry) => entry.userId === person.userId))]);
  const submit = (): void => {
    onClose();
    onSubmit(chosen);
  };
  const detailOf = (person: GroupChatPerson): string | undefined => {
    if (alreadyIn.has(person.userId)) return alreadyInNote;
    if (outsideNote && !insideIds.has(person.userId)) return outsideNote;
    return person.userName ? `@${person.userName}` : undefined;
  };

  return (
    <PickerSheet visible title={title} onClose={onClose} actionLabel={chosen.length > 0 ? `${actionLabel} ${chosen.length}` : actionLabel} onAction={submit} isActionDisabled={chosen.length === 0 && initial.length === 0} isTall>
      <SheetSearch value={text} onChange={setText} placeholder="Search by name or username" />
      {chosen.length > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.strip} contentContainerStyle={styles.chosen}>
          {chosen.map((person) => (
            <Pressable key={person.userId} accessibilityRole="button" accessibilityLabel={`Remove ${person.name}`} onPress={() => toggle(person)} hitSlop={{ top: 4, bottom: 4 }} style={[styles.chip, { backgroundColor: colors.control }]}>
              <Text numberOfLines={1} style={{ maxWidth: 140, color: colors.text, fontSize: 14, fontWeight: '600' }}>{person.name}</Text>
              <X size={16} color={colors.icon} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <View style={{ flex: 1 }}>
        <FlashList
          data={shown}
          extraData={[chosenIds, alreadyIn]}
          keyExtractor={(person) => person.userId}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <PickerRow
              role="checkbox"
              label={item.name}
              detail={detailOf(item)}
              leading={<UserAvatar userId={item.userId} profileImage={item.profileImage} firstName={item.name} size={32} />}
              isSelected={chosenIds.has(item.userId)}
              isDisabled={alreadyIn.has(item.userId)}
              onPress={() => toggle(item)}
            />
          )}
          ListHeaderComponent={canSelectEveryone ? <PickerRow role="button" label="Select everyone" detail={`${addable.length} people from the Community`} leading={<UsersRound size={20} color={colors.accentText} />} onPress={selectEveryone} /> : null}
          ListEmptyComponent={<SheetNote text={isLoading ? 'Loading people…' : isSearching ? 'Searching Ourlime…' : text.trim() ? 'Nobody matches.' : 'Search for people by name or username.'} />}
        />
      </View>
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  strip: { flexGrow: 0 },
  chosen: { gap: 8, paddingHorizontal: 16, paddingVertical: 8 },
  chip: { minHeight: 36, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, borderRadius: 18 },
});
