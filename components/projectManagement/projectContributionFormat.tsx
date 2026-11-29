import { View } from 'react-native';
import { Skeleton } from '@/components/ui/Skeleton';
import { SkeletonLine } from '@/components/ui/WorkspaceSkeletonParts';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type { ProjectTone } from '@/components/projectManagement/ProjectUiParts';
import type { ProjectContributionOfferStatus, ProjectContributionRequestState } from '@/lib/types/projectContributionRequests';

/** A request's state in words (shown beside colour, never colour alone). */
export function contributionStateLabel(state: ProjectContributionRequestState): { label: string; tone: ProjectTone } {
  if (state === 'open') return { label: 'Open', tone: 'success' };
  if (state === 'full') return { label: 'Full', tone: 'info' };
  if (state === 'expired') return { label: 'Past close date', tone: 'warning' };
  return { label: 'Closed', tone: 'neutral' };
}

/** An offer's status in words. `forOfferer` words "accepted" for the person who offered. */
export function contributionOfferLabel(status: ProjectContributionOfferStatus, forOfferer: boolean): { label: string; tone: ProjectTone } {
  if (status === 'pending') return { label: 'Pending', tone: 'warning' };
  if (status === 'accepted') return { label: forOfferer ? 'Accepted – check your project invitations' : 'Accepted – invited', tone: 'success' };
  if (status === 'declined') return { label: 'Declined', tone: 'danger' };
  if (status === 'withdrawn') return { label: 'Withdrawn', tone: 'neutral' };
  return { label: 'Closed', tone: 'neutral' };
}

/** Two placeholder request cards while the first page loads. */
export function ContributionRequestsSkeleton() {
  const { colors } = useAppTheme();
  return (
    <View accessibilityLabel="Loading contribution requests" accessibilityRole="progressbar" style={{ gap: 10 }}>
      {[0, 1].map((index) => (
        <View key={index} style={{ padding: 14, gap: 8, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
          <SkeletonLine fontSize={14} width={index === 0 ? '64%' : '52%'} />
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Skeleton width={56} height={21} borderRadius={12} />
            <Skeleton width={80} height={21} borderRadius={12} />
          </View>
          <SkeletonLine fontSize={12} width="40%" />
        </View>
      ))}
    </View>
  );
}
