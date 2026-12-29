import { StyleSheet, View } from 'react-native';
import { Skeleton, SkeletonCircle } from '@/components/ui/Skeleton';

const TITLE_WIDTHS = ['72%', '54%', '66%', '48%', '60%', '70%'] as const;

/** A heading and task rows, in the places the real ones take. */
export default function MyWorkSkeleton() {
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading your tasks">
      <View style={styles.heading}><Skeleton width={96} height={16} /></View>
      {TITLE_WIDTHS.map((width) => (
        <View key={width} style={styles.row}>
          <View style={styles.check}><SkeletonCircle size={24} /></View>
          <View style={styles.body}><Skeleton width={width} height={16} /><Skeleton width="40%" height={12} /></View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  heading: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
  row: { flexDirection: 'row', paddingLeft: 4, paddingRight: 16 },
  check: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, minHeight: 56, justifyContent: 'center', gap: 8 },
});
