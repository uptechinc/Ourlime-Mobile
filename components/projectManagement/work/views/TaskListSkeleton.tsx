import { StyleSheet, View } from 'react-native';
import { PROJECT_GUTTER } from '@/components/projectManagement/ProjectUiParts';
import { Skeleton, SkeletonCircle } from '@/components/ui/Skeleton';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

const GROUPS: readonly { id: string; titles: readonly `${number}%`[] }[] = [{ id: 'first', titles: ['72%', '54%', '64%'] }, { id: 'second', titles: ['60%', '48%'] }];

/** The list while the first tasks load: search row, group headers and cards in their own places. */
export default function TaskListSkeleton() {
  const { colors } = useAppTheme();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading tasks" style={{ flex: 1, overflow: 'hidden' }}>
      <View style={styles.toolbar}><View style={{ flex: 1 }}><Skeleton height={44} borderRadius={12} /></View><Skeleton width={44} height={44} borderRadius={12} /><Skeleton width={44} height={44} borderRadius={12} /></View>
      {GROUPS.map((group) => (
        <View key={group.id}>
          <View style={styles.header}><Skeleton width={18} height={18} borderRadius={9} /><Skeleton width={96} height={14} /></View>
          {group.titles.map((width) => (
            <View key={width} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
              <SkeletonCircle size={24} />
              <View style={{ flex: 1, gap: 16 }}><Skeleton width={width} height={16} /><Skeleton width="82%" height={16} /></View>
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', gap: 8, paddingHorizontal: PROJECT_GUTTER, paddingVertical: 8 },
  header: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: PROJECT_GUTTER },
  card: { minHeight: 88, flexDirection: 'row', gap: 12, padding: 12, marginHorizontal: PROJECT_GUTTER, marginBottom: 8, borderRadius: 14, borderWidth: 1 },
});
