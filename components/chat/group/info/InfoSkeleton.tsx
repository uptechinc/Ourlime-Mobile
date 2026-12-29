import { View } from 'react-native';
import { Skeleton, SkeletonCircle } from '@/components/ui/Skeleton';

/** Chat info while it loads: photo, name, actions and the first people. */
export default function InfoSkeleton() {
  return (
    <View accessible accessibilityLabel="Loading group info" style={{ paddingVertical: 24, gap: 16 }}>
      <View style={{ alignItems: 'center', gap: 12 }}>
        <Skeleton width={96} height={96} borderRadius={27} />
        <Skeleton width={160} height={20} borderRadius={6} />
        <Skeleton width={120} height={12} borderRadius={4} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16 }}>
        {[0, 1, 2].map((action) => <View key={action} style={{ flex: 1 }}><Skeleton width="100%" height={60} borderRadius={12} /></View>)}
      </View>
      {[0, 1, 2, 3].map((person) => (
        <View key={person} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 }}>
          <SkeletonCircle size={40} />
          <Skeleton width="50%" height={14} borderRadius={4} />
        </View>
      ))}
    </View>
  );
}
