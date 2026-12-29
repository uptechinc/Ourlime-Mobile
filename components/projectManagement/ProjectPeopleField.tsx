import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { UserPlus } from 'lucide-react-native';
import { PROJECT_RIPPLE } from '@/components/projectManagement/ProjectUiParts';
import PeopleSheet from '@/components/projectManagement/work/pickers/PeopleSheet';
import { peopleLabel, type PickerPerson } from '@/components/projectManagement/work/pickers/pickerPeople';
import { useAppData } from '@/lib/contexts/AppDataContext';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useKnownPeople } from '@/lib/hooks/useKnownPeople';
import { usePickablePeople } from '@/lib/hooks/usePickablePeople';

type ProjectPeopleFieldProps = { value: string[]; isDisabled: boolean; onChange: (userIds: string[]) => void };

/** People to invite to a new project, from colleagues and friends. Left out when the person has none yet. */
export default function ProjectPeopleField({ value, isDisabled, onChange }: ProjectPeopleFieldProps) {
  const { colors } = useAppTheme();
  const { activeUserId } = useAppData();
  const currentUserId = activeUserId ?? '';
  const [isOpen, setIsOpen] = useState(false);
  const { people: known } = usePickablePeople(useKnownPeople([currentUserId]), '');
  const people = useMemo(() => known.map((person): PickerPerson => ({ id: person.userId, name: person.name, userName: person.userName, avatar: person.profileImage, pending: false })), [known]);
  const label = peopleLabel(value, (id) => people.find((person) => person.id === id)?.name ?? 'Member', currentUserId);
  if (people.length === 0) return null;
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: colors.secondaryText, fontSize: 14, fontWeight: '700' }}>People (optional)</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={label ? `People: ${label}` : 'Add people'} accessibilityHint="Opens the list of people" disabled={isDisabled} onPress={() => setIsOpen(true)} android_ripple={PROJECT_RIPPLE} style={[styles.field, { borderColor: colors.border, backgroundColor: colors.input }]}>
        <UserPlus size={18} color={colors.icon} />
        <Text numberOfLines={1} style={{ flex: 1, color: label ? colors.text : colors.mutedText, fontSize: 16 }}>{label || 'Add people'}</Text>
      </Pressable>
      <PeopleSheet visible={isOpen} title="Add people" people={people} currentUserId={currentUserId} selectedIds={value} onChange={onChange} onClose={() => setIsOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({ field: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, overflow: 'hidden' } });
