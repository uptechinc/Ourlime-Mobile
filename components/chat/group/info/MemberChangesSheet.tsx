import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { format } from 'date-fns';
import { ChevronDown, RotateCcw, UserMinus, UserPlus } from 'lucide-react-native';
import PickerRow from '@/components/projectManagement/work/pickers/PickerRow';
import PickerSheet from '@/components/projectManagement/work/pickers/PickerSheet';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { useMemberChanges } from '@/lib/hooks/useMemberChanges';
import SheetNote from './SheetNote';

type MemberChangesSheetProps = { chatId: string; clearedAt: number; onClose: () => void };

/** Who joined, left, was added or removed, newest first, as the chat's own lines tell it. */
export default function MemberChangesSheet({ chatId, clearedAt, onClose }: MemberChangesSheetProps) {
  const { colors } = useAppTheme();
  const { changes, hasOlder, isLoading, errorMessage, loadMore } = useMemberChanges(chatId, clearedAt);
  const more = errorMessage ? (
    <>
      <SheetNote text={errorMessage} />
      <PickerRow role="button" label="Try again" leading={<RotateCcw size={20} color={colors.icon} />} onPress={loadMore} />
    </>
  ) : hasOlder ? (
    <PickerRow role="button" label="Show older" leading={isLoading ? <ActivityIndicator accessibilityLabel="Loading older changes" color={colors.accent} /> : <ChevronDown size={20} color={colors.icon} />} isDisabled={isLoading} onPress={loadMore} />
  ) : null;

  return (
    <PickerSheet visible isTall title="Member changes" onClose={onClose}>
      {changes === null ? more ?? <ActivityIndicator accessibilityLabel="Loading the changes" color={colors.accent} style={styles.loading} /> : (
        <View style={styles.fill}>
          <FlashList
            data={changes}
            keyExtractor={(change) => change.id}
            renderItem={({ item }) => {
              const Icon = item.kind === 'in' ? UserPlus : UserMinus;
              return (
                <View accessible style={styles.change}>
                  <Icon size={18} color={item.kind === 'in' ? colors.accentText : colors.icon} />
                  <View style={styles.copy}>
                    <Text style={{ color: colors.text, fontSize: 15, lineHeight: 20 }}>{item.text}</Text>
                    <Text style={{ color: colors.mutedText, fontSize: 13 }}>{format(item.at, 'd MMM yyyy, h:mm a')}</Text>
                  </View>
                </View>
              );
            }}
            ListEmptyComponent={more ? null : <SheetNote text="No changes yet." />}
            ListFooterComponent={more}
          />
        </View>
      )}
    </PickerSheet>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  loading: { paddingVertical: 24 },
  change: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 16, paddingVertical: 10 },
  copy: { flex: 1, minWidth: 0 },
});
