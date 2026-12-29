import { View } from 'react-native';
import { Skeleton, SkeletonCircle } from '@/components/ui/Skeleton';

const WIDTHS = [[128, '78%'], [104, '62%'], [140, '85%'], [96, '55%'], [120, '70%'], [110, '66%']] as const;

/** The list while it loads: the same photo, name, time and preview places as ChatRow. */
export default function ChatListSkeleton({ count = 8, isSquare = false }: { count?: number; isSquare?: boolean }) {
  return (
    <View accessible accessibilityLabel="Loading chats">
      {Array.from({ length: count }, (_, index) => {
        const [name, preview] = WIDTHS[index % WIDTHS.length];
        return (
          <View key={index} style={{ minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
            {isSquare ? <Skeleton width={52} height={52} borderRadius={15} /> : <SkeletonCircle size={52} />}
            <View style={{ flex: 1, gap: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Skeleton width={name} height={14} borderRadius={4} />
                <Skeleton width={36} height={10} borderRadius={4} />
              </View>
              <Skeleton width={preview} height={12} borderRadius={4} />
            </View>
          </View>
        );
      })}
    </View>
  );
}
