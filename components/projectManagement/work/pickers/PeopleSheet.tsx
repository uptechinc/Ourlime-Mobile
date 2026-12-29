import { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { UserPlus, Users } from 'lucide-react-native';
import { ProjectPill } from '@/components/projectManagement/ProjectUiParts';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { matchPeople, sortPeople, type PickerPerson } from '@/components/projectManagement/work/pickers/pickerPeople';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { usePeopleSearch } from '@/lib/hooks/usePeopleSearch';

export type PeopleSheetProps = {
  visible: boolean;
  title?: string;
  /** peopleOfTeam(teamMembers) or peopleOfWork(project.members); pass live ones so an invited person appears. */
  people: readonly PickerPerson[];
  currentUserId: string;
  selectedIds: readonly string[];
  /** Several people (the default): taps add and remove, and closing saves. One: a tap chooses and closes. */
  isMultiple?: boolean;
  /** Only this person can be chosen (contributors may give work only to themselves). */
  onlyMe?: boolean;
  /** Pass both to offer "Everyone". */
  isEveryone?: boolean;
  onSelectEveryone?: () => void;
  /** Called once when the choice changed. */
  onChange: (ids: string[]) => void;
  /** Pass useProjectInvite(projectId) when this person may invite. True when the invitation went out. */
  onInvite?: (target: string, name: string) => Promise<boolean>;
  onClose: () => void;
};
type Row = { kind: 'everyone' } | { kind: 'person'; person: PickerPerson } | { kind: 'invite'; target: string; name: string; detail: string; avatar: string; userId: string };

/** Mounted only while open, so every opening starts from the current choice. */
export default function PeopleSheet(props: PeopleSheetProps) {
  return props.visible ? <PeopleSheetContent {...props} /> : null;
}

function PeopleSheetContent({ title = 'Assign to', people, currentUserId, selectedIds, isMultiple = true, onlyMe = false, isEveryone = false, onSelectEveryone, onChange, onInvite, onClose }: PeopleSheetProps) {
  const { colors } = useAppTheme();
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState<string[]>(() => (isEveryone ? [] : [...selectedIds]));
  const [invitingTarget, setInvitingTarget] = useState('');
  // The order is kept from when the sheet opened: rows must not move under a finger.
  const listed = useMemo(() => sortPeople(onlyMe ? people.filter((person) => person.id === currentUserId || selectedIds.includes(person.id)) : people, currentUserId), [currentUserId, onlyMe, people, selectedIds]);
  const matches = useMemo(() => matchPeople(listed, query, currentUserId), [currentUserId, listed, query]);
  const text = query.trim();
  const canInvite = Boolean(onInvite) && text.length > 0 && matches.length === 0;
  const found = usePeopleSearch(canInvite && !text.includes('@', 1) ? text : '');

  const rows: Row[] = [
    ...(onSelectEveryone && !text && !onlyMe ? [{ kind: 'everyone' } as const] : []),
    ...matches.map((person): Row => ({ kind: 'person', person })),
    ...(canInvite ? found.people.map((person): Row => ({ kind: 'invite', target: person.uid, userId: person.uid, name: [person.firstName, person.lastName].filter(Boolean).join(' ') || person.userName || 'Member', detail: 'Invite to this project', avatar: person.profilePicture ?? '' })) : []),
    ...(canInvite && !found.isSearching && found.people.length === 0 ? [{ kind: 'invite', target: text, userId: '', name: text, detail: 'Username or email', avatar: '' } as const] : []),
  ];

  const handleClose = (): void => {
    onClose();
    const before = isEveryone ? [] : selectedIds;
    if (isMultiple && (chosen.length !== before.length || chosen.some((id) => !before.includes(id)))) onChange(chosen);
  };
  const handlePress = (id: string): void => {
    if (isMultiple) { setChosen((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id])); return; }
    onClose();
    onChange(selectedIds.includes(id) ? [] : [id]);
  };
  /** On an "Everyone" task a second tap leaves it to nobody. */
  const handleEveryone = (): void => {
    onClose();
    if (isEveryone) onChange([]);
    else onSelectEveryone?.();
  };
  const handleInvite = async (row: Extract<Row, { kind: 'invite' }>): Promise<void> => {
    if (!onInvite || invitingTarget) return;
    setInvitingTarget(row.target);
    const isInvited = await onInvite(row.target, row.name);
    setInvitingTarget('');
    if (!isInvited) return;
    setQuery('');
    if (row.userId && isMultiple) setChosen((current) => [...new Set([...current, row.userId])]);
  };

  const renderRow = ({ item }: { item: Row }) => {
    if (item.kind === 'everyone') return <PickerRow label="Everyone" detail="All members of this project" leading={<Users size={20} color={colors.icon} />} isSelected={isEveryone && chosen.length === 0} onPress={handleEveryone} />;
    if (item.kind === 'invite') {
      return (
        <PickerRow
          role="button"
          label={item.userId ? item.name : `Invite "${item.name}"`}
          detail={item.detail}
          leading={item.userId ? <UserAvatar userId={item.userId} profileImage={item.avatar} firstName={item.name} size={32} /> : <UserPlus size={20} color={colors.accentText} />}
          trailing={invitingTarget === item.target ? <ActivityIndicator size="small" color={colors.accent} /> : item.userId ? <UserPlus size={20} color={colors.accentText} /> : undefined}
          isDisabled={Boolean(invitingTarget)}
          onPress={() => void handleInvite(item)}
        />
      );
    }
    const { person } = item;
    const isMe = person.id === currentUserId;
    return (
      <PickerRow
        role={isMultiple ? 'checkbox' : 'radio'}
        label={isMe ? 'Me' : person.name}
        detail={person.userName ? `@${person.userName}` : undefined}
        accessibilityLabel={`${isMe ? 'Me' : person.name}${person.pending ? ', invited' : ''}`}
        leading={<UserAvatar userId={person.id} profileImage={person.avatar} firstName={person.name} size={32} />}
        trailing={person.pending ? <ProjectPill label="Invited" tone="neutral" /> : undefined}
        isSelected={chosen.includes(person.id)}
        isDisabled={onlyMe && !isMe}
        onPress={() => handlePress(person.id)}
      />
    );
  };

  return (
    <PickerSheet visible title={title} onClose={handleClose} actionLabel={isMultiple ? 'Done' : undefined} isTall>
      {onlyMe ? <Text style={[styles.note, { color: colors.mutedText }]}>As a contributor you can give work only to yourself.</Text> : (
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={onInvite ? 'Search or invite by username or email' : 'Search people'}
          placeholderTextColor={colors.mutedText}
          accessibilityLabel="Search people"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={254}
          style={[styles.search, { color: colors.text, backgroundColor: colors.input, borderColor: colors.border }]}
        />
      )}
      <View style={styles.list}>
        <FlashList
          data={rows}
          extraData={[chosen, invitingTarget]}
          renderItem={renderRow}
          keyExtractor={(row) => (row.kind === 'person' ? row.person.id : row.kind === 'invite' ? `invite:${row.target}` : 'everyone')}
          getItemType={(row) => row.kind}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={<Text accessibilityLiveRegion="polite" style={[styles.note, { color: colors.mutedText }]}>{found.isSearching ? 'Searching Ourlime…' : text ? 'Nobody matches.' : 'Nobody here yet.'}</Text>}
        />
      </View>
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  search: { minHeight: 48, marginHorizontal: 16, marginVertical: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, fontSize: 16 },
  note: { paddingHorizontal: 16, paddingVertical: 12, fontSize: 14 },
  list: { flex: 1 },
});
