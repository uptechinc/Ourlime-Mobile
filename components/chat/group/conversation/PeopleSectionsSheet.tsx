import { StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import SheetNote from '@/components/chat/group/info/SheetNote';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import UserAvatar from '@/components/ui/UserAvatar';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

export type SheetPerson = { userId: string; name: string; image: string; detail?: string };
export type PeopleSection = { key: string; title: string; people: SheetPerson[] };

type PeopleSectionsSheetProps = { title: string; sections: PeopleSection[]; emptyText: string; onClose: () => void };
type SheetRow = { kind: 'title'; key: string; title: string } | { kind: 'person'; key: string; person: SheetPerson };

/** People under headings: who read a message, who voted for what. */
export default function PeopleSectionsSheet({ title, sections, emptyText, onClose }: PeopleSectionsSheetProps) {
  const { colors } = useAppTheme();
  const rows = sections.flatMap((section): SheetRow[] => [
    { kind: 'title', key: section.key, title: `${section.title} (${section.people.length})` },
    ...section.people.map((person): SheetRow => ({ kind: 'person', key: `${section.key}:${person.userId}`, person })),
  ]);
  return (
    <PickerSheet visible isTall title={title} onClose={onClose}>
      <View style={styles.fill}>
        <FlashList
          data={rows}
          keyExtractor={(row) => row.key}
          getItemType={(row) => row.kind}
          renderItem={({ item }) => (item.kind === 'title' ? (
            <Text accessibilityRole="header" style={[styles.heading, { color: colors.mutedText }]}>{item.title}</Text>
          ) : (
            <View accessible accessibilityLabel={[item.person.name, item.person.detail].filter(Boolean).join(', ')} style={styles.person}>
              <UserAvatar userId={item.person.userId} profileImage={item.person.image} firstName={item.person.name} size={36} />
              <View style={styles.copy}>
                <Text numberOfLines={1} style={{ color: colors.text, fontSize: 16 }}>{item.person.name}</Text>
                {item.person.detail ? <Text numberOfLines={1} style={{ color: colors.mutedText, fontSize: 13 }}>{item.person.detail}</Text> : null}
              </View>
            </View>
          ))}
          ListEmptyComponent={<SheetNote text={emptyText} />}
        />
      </View>
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  heading: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4, fontSize: 13, fontWeight: '700' },
  person: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  copy: { flex: 1, minWidth: 0 },
});
