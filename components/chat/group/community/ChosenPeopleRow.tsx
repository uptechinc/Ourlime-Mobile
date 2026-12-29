import { ChevronRight, UserPlus } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { GroupChatPerson } from '@/lib/types/groupChat';

type ChosenPeopleRowProps = { people: readonly GroupChatPerson[]; isDisabled: boolean; onPress: () => void };

/** "Add people", or who was chosen so far. */
export default function ChosenPeopleRow({ people, isDisabled, onPress }: ChosenPeopleRowProps) {
  const { colors } = useAppTheme();
  const names = people.slice(0, 3).map((person) => person.name.split(' ')[0]).join(', ');
  const rest = people.length - 3;
  return (
    <PickerRow
      role="button"
      label={people.length > 0 ? `People: ${people.length}` : 'Add people'}
      detail={people.length > 0 ? `${names}${rest > 0 ? ` and ${rest} more` : ''}` : 'You can also do this later'}
      leading={<UserPlus size={20} color={colors.icon} />}
      trailing={<ChevronRight size={20} color={colors.mutedText} />}
      isDisabled={isDisabled}
      onPress={onPress}
    />
  );
}
