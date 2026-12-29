import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import MyWorkSkeleton from '@/components/projectManagement/work/home/MyWorkSkeleton';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  PageHeaderSkeleton,
  SkeletonLine,
} from '@/components/ui/WorkspaceSkeletonParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';

type PercentWidth = `${number}%`;

/* ------------------------------------------------------------------ */
/* Projects list (app/projectManagement/index.tsx)                     */
/* ------------------------------------------------------------------ */

/** Mirrors one project card in "Your Projects": title + menu, badges, description, owner, progress, meta rows, footer. */
export function ProjectCardSkeleton({ titleWidth }: { titleWidth: PercentWidth }): ReactNode {
  const { colors } = useAppTheme();
  return (
    <View style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 16, padding: 16, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Skeleton width={40} height={40} borderRadius={12} />
        <View style={{ flex: 1, gap: 4 }}>
          <SkeletonLine fontSize={16} width={titleWidth} />
          <SkeletonLine fontSize={13} width="44%" />
        </View>
      </View>
      <Skeleton width="100%" height={6} borderRadius={3} />
      <SkeletonLine fontSize={13} width="64%" />
    </View>
  );
}

/** E-Projects home while the page opens: the header, the two tabs and My work, which shows first. */
export function ProjectsPageSkeleton(): ReactNode {
  const { colors } = useAppTheme();
  return (
    <SafeAreaView /* discipline-exempt safe-area-edges: the header above applies the top inset */ edges={['left', 'right']} style={{ flex: 1, backgroundColor: colors.canvas }}>
      <PageHeaderSkeleton titleWidth={92} />
      <View style={{ paddingHorizontal: 16, paddingVertical: 12 }}><Skeleton height={48} borderRadius={14} /></View>
      <MyWorkSkeleton />
    </SafeAreaView>
  );
}
