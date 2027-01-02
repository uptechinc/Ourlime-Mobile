import { StyleSheet, Text, View } from 'react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { usePeopleSearch } from '@/lib/hooks/usePeopleSearch';
import type { UserProfile } from '@/lib/services/AuthService';
import SheetNote from '../info/SheetNote';

const SEARCHED = 15;
const SHOWN = 8;

type ChatPeopleResultsProps = {
  search: string;
  /** People the list above already covers. */
  knownIds: ReadonlySet<string>;
  /** The list above found nothing, so this says so too when it has nobody. */
  isOnlyResult: boolean;
  onOpen: (userId: string) => void;
};

const nameOf = (person: UserProfile): string => `${person.firstName} ${person.lastName}`.trim() || person.userName || 'Member';

/** Under the found chats: people on Ourlime with that name, to write to for the first time. */
export default function ChatPeopleResults({ search, knownIds, isOnlyResult, onOpen }: ChatPeopleResultsProps) {
  const { colors } = useAppTheme();
  const { people, isSearching, hasError } = usePeopleSearch(search, SEARCHED);
  const others = people.filter((person) => !knownIds.has(person.uid)).slice(0, SHOWN);
  if (others.length === 0) {
    if (isSearching) return <SheetNote text="Searching people…" />;
    if (hasError) return <SheetNote text="People could not be searched. Check your connection." />;
    return isOnlyResult ? <SheetNote text={search.trim().length < 2 ? 'Type at least 2 letters to find anyone on Ourlime.' : 'No one found.'} /> : null;
  }
  return (
    <View>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.mutedText }]}>People</Text>
      {others.map((person) => (
        <PickerRow
          key={person.uid}
          role="button"
          label={nameOf(person)}
          detail={person.userName ? `@${person.userName}` : undefined}
          leading={<UserAvatar userId={person.uid} profileImage={person.profilePicture} firstName={person.firstName || person.userName} size={32} />}
          onPress={() => onOpen(person.uid)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({ title: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4, fontSize: 13, fontWeight: '700' } });
