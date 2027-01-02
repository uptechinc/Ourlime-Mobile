import { useCallback, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import AnalyticsTrendSection from '@/components/admin/analytics/AnalyticsTrendSection';
import AdminSection from '@/components/admin/AdminSection';
import AdminStatCard, { AdminStatGrid } from '@/components/admin/AdminStatCard';
import AdminState from '@/components/admin/AdminState';
import { space, type } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { adminAnalyticsService } from '@/lib/services/AdminAnalyticsService';
import type { AdminAnalyticsOverview, AnalyticsRange } from '@/lib/types/adminAnalytics';

type AnalyticsRangeReportProps = { range: AnalyticsRange };

const formatCount = (value: number | null): string => (value === null ? '—' : value.toLocaleString());

/** What happened in the chosen period. Give it a new key for a new period. */
export default function AnalyticsRangeReport({ range }: AnalyticsRangeReportProps) {
	const { colors } = useAppTheme();
	const [overview, setOverview] = useState<AdminAnalyticsOverview | null>(null);
	const [error, setError] = useState('');
	const mountedRef = useRef(true);

	const load = useCallback(async (): Promise<void> => {
		setError('');
		try {
			const loaded = await adminAnalyticsService.fetchOverview(range);
			if (mountedRef.current) setOverview(loaded);
		} catch (loadError: unknown) {
			console.error('[AnalyticsRangeReport.load] Error:', loadError instanceof Error ? loadError.message : loadError);
			if (mountedRef.current) setError('The analytics could not be loaded.');
		}
	}, [range]);

	useEffect(() => {
		mountedRef.current = true;
		void load();
		return () => { mountedRef.current = false; };
	}, [load]);

	if (error) return <AdminState kind="error" message={error} onRetry={() => void load()} />;
	const isLoading = !overview;
	const reportTotal = (overview?.pendingReports ?? 0) + (overview?.resolvedReports ?? 0);
	const resolvedShare = overview && overview.pendingReports !== null && overview.resolvedReports !== null && reportTotal > 0 ? `${Math.round((overview.resolvedReports / reportTotal) * 100)}%` : '—';

	return (
		<View style={{ gap: space.xl }}>
			<AdminStatGrid>
				<AdminStatCard label="New members" icon="user-plus" value={formatCount(overview?.members ?? null)} loading={isLoading} />
				<AdminStatCard label="Published content" hint="Posts, limes, moments, polls and blogs" icon="file-text" value={formatCount(overview?.content ?? null)} loading={isLoading} />
				<AdminStatCard label="Engagement" hint="Connections, follows, comments, likes and event sign-ups" icon="heart" value={formatCount(overview?.engagement ?? null)} loading={isLoading} />
				<AdminStatCard label="Page views" hint="Website pages" icon="eye" value={formatCount(overview?.pageViews ?? null)} loading={isLoading} />
			</AdminStatGrid>
			{overview?.isPartial ? <Text style={[type.body, { color: colors.warningText }]}>Some numbers could not be counted. They show as “—”.</Text> : null}

			<AnalyticsTrendSection range={range} />

			<AdminSection title="Moderation" description="All open and closed work, not only from this period.">
				<AdminStatGrid>
					<AdminStatCard label="Reports waiting" icon="flag" value={formatCount(overview?.pendingReports ?? null)} tone={overview?.pendingReports ? 'pending' : 'neutral'} loading={isLoading} />
					<AdminStatCard label="Reports resolved" hint={`${resolvedShare} of all reports`} icon="check-circle" value={formatCount(overview?.resolvedReports ?? null)} loading={isLoading} />
					<AdminStatCard label="Products waiting" icon="shopping-bag" value={formatCount(overview?.pendingProducts ?? null)} tone={overview?.pendingProducts ? 'pending' : 'neutral'} loading={isLoading} />
				</AdminStatGrid>
			</AdminSection>

			{overview?.domains.map((domain) => (
				<AdminSection key={domain.id} title={domain.label} description={domain.description} collapsible={{ initiallyOpen: false }}>
					<AdminStatGrid>
						{domain.metrics.map((metric) => <AdminStatCard key={metric.key} compact label={metric.label} hint={metric.description} value={formatCount(metric.value)} />)}
					</AdminStatGrid>
				</AdminSection>
			))}
		</View>
	);
}
