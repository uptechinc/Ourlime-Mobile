import { useCallback, useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import AnalyticsRangeReport from '@/components/admin/analytics/AnalyticsRangeReport';
import { resolveAdminDateRange, type AdminDateRangePreset } from '@/components/admin/AdminFilterSheet';
import DateTimeField from '@/components/ui/DateTimeField';
import type { AnalyticsRange } from '@/lib/types/adminAnalytics';
import AdminScreen, { type AdminScreenState } from '@/components/admin/AdminScreen';
import AdminSection from '@/components/admin/AdminSection';
import AdminStatCard, { AdminStatGrid } from '@/components/admin/AdminStatCard';
import AdminState from '@/components/admin/AdminState';
import AdminToolbar from '@/components/admin/AdminToolbar';
import type { AnyFilterGroup, FilterValues } from '@/components/ui/FilterSheet';
import { readSingleFilter } from '@/components/ui/FilterSheet';
import { getAdminTone, space, type, type AdminIconName } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { AdminWorkspaceService, type AdminAnalyticsSnapshot } from '@/lib/services/AdminWorkspaceService';

const workspaceService = AdminWorkspaceService.getInstance();

type AnalyticsDomain = AdminAnalyticsSnapshot['metrics'][number]['domain'];
type DomainFilter = AnalyticsDomain | 'all';

const DOMAIN_LABELS: { readonly [domain in DomainFilter]: string } = {
	all: 'All domains',
	audience: 'Audience',
	social: 'Social',
	communities: 'Communities',
	events: 'Events',
	marketplace: 'Marketplace',
	administration: 'Administration',
};

const DOMAIN_ICONS: { readonly [domain in AnalyticsDomain]: AdminIconName } = {
	audience: 'users',
	social: 'message-circle',
	communities: 'layers',
	events: 'calendar',
	marketplace: 'shopping-bag',
	administration: 'shield',
};

const DOMAIN_OPTIONS = (Object.keys(DOMAIN_LABELS) as DomainFilter[]).map((value) => ({ value, label: DOMAIN_LABELS[value] }));

type Period = Exclude<AdminDateRangePreset, 'this_month' | 'all'> | 'custom';
const DEFAULT_PERIOD: Period = '30d';
const PERIOD_OPTIONS: { value: Period; label: string }[] = [
	{ value: 'today', label: 'Today' },
	{ value: '24h', label: 'Last 24 hours' },
	{ value: '7d', label: 'Last 7 days' },
	{ value: '30d', label: 'Last 30 days' },
	{ value: '90d', label: 'Last 90 days' },
	{ value: 'custom', label: 'Choose the days' },
];

/** The chosen period, or null while the custom days are not complete. */
function resolvePeriod(period: Period, firstDay: Date | null, lastDay: Date | null): AnalyticsRange | null {
	const now = new Date();
	if (period !== 'custom') {
		const { startDate } = resolveAdminDateRange({ preset: period }, now);
		return startDate ? { start: startDate, end: now } : null;
	}
	if (!firstDay || !lastDay || lastDay < firstDay) return null;
	const start = new Date(firstDay.getFullYear(), firstDay.getMonth(), firstDay.getDate());
	const end = new Date(lastDay.getFullYear(), lastDay.getMonth(), lastDay.getDate(), 23, 59, 59, 999);
	return { start, end: end > now ? now : end };
}

const isDomainFilter = (value: string | undefined): value is DomainFilter => value !== undefined && value in DOMAIN_LABELS;

export default function AdminAnalyticsWorkspace() {
	const { colors } = useAppTheme();
	const pending = getAdminTone(colors, 'pending');
	const [snapshot, setSnapshot] = useState<AdminAnalyticsSnapshot>({
		metrics: [],
		unavailableCollections: [],
	});
	const [hasLoaded, setHasLoaded] = useState(false);
	const [period, setPeriod] = useState<Period>(DEFAULT_PERIOD);
	const [firstDay, setFirstDay] = useState<Date | null>(null);
	const [lastDay, setLastDay] = useState<Date | null>(null);
	const [reloadKey, setReloadKey] = useState(0);
	const [isAllTime, setIsAllTime] = useState(false);
	// eslint-disable-next-line react-hooks/exhaustive-deps -- a refresh moves the end of the period to now
	const range = useMemo(() => resolvePeriod(period, firstDay, lastDay), [period, firstDay, lastDay, reloadKey]);
	const [domain, setDomain] = useState<DomainFilter>('all');
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async (isRefresh = false) => {
		if (isRefresh) setRefreshing(true);
		else setLoading(true);
		setError(null);
		try {
			setSnapshot(await workspaceService.fetchAnalytics());
			setHasLoaded(true);
		} catch (loadError: unknown) {
			console.error('[AdminAnalyticsWorkspace.load] Error:', loadError);
			setError(loadError instanceof Error ? loadError.message : 'Analytics could not be loaded.');
		} finally {
			setLoading(false);
			setRefreshing(false);
		}
	}, []);

	// The totals are only needed on their own tab.
	useEffect(() => {
		if (isAllTime) void load();
	}, [isAllTime, load]);

	const metrics = useMemo(
		() => (domain === 'all' ? snapshot.metrics : snapshot.metrics.filter((metric) => metric.domain === domain)),
		[domain, snapshot.metrics]
	);
	const totalActivity = metrics.reduce((sum, metric) => sum + metric.count, 0);

	const periodGroups: AnyFilterGroup[] = [
		{ key: 'period', label: 'Period', options: PERIOD_OPTIONS, value: period, defaultValue: DEFAULT_PERIOD },
	];
	const handleApplyPeriod = (next: FilterValues) => {
		const nextPeriod = readSingleFilter(next, 'period');
		setPeriod(PERIOD_OPTIONS.find((option) => option.value === nextPeriod)?.value ?? DEFAULT_PERIOD);
	};
	const filterGroups: AnyFilterGroup[] = [
		{ key: 'domain', label: 'Domain', options: DOMAIN_OPTIONS, value: domain, defaultValue: 'all' },
	];
	const handleApplyFilters = (next: FilterValues) => {
		const nextDomain = readSingleFilter(next, 'domain');
		setDomain(isDomainFilter(nextDomain) ? nextDomain : 'all');
	};

	const screenState: AdminScreenState =
		!isAllTime ? { kind: 'ready' } : loading && !hasLoaded
			? { kind: 'loading', variant: 'cards' }
			: error && !hasLoaded
				? { kind: 'error', message: error }
				: metrics.length === 0
					? domain === 'all'
						? { kind: 'empty', title: 'No analytics yet', description: 'No collection totals were returned. Pull down to refresh.', icon: 'bar-chart-2' }
						: {
								kind: 'empty',
								title: `No data for ${DOMAIN_LABELS[domain]} yet`,
								description: 'Try another domain, or show every domain.',
								icon: 'bar-chart-2',
								filtered: true,
								onClearFilters: () => setDomain('all'),
							}
					: { kind: 'ready' };

	return (
		<AdminScreen
			title="Analytics"
			subtitle={isAllTime ? 'Every record since the start' : 'What happened in this period'}
			state={screenState}
			onRefresh={() => (isAllTime ? load(true) : setReloadKey((current) => current + 1))}
			refreshing={refreshing}
			toolbar={
				<AdminToolbar
					segments={{ value: isAllTime ? 'all' : 'period', options: [{ value: 'period', label: 'By period' }, { value: 'all', label: 'All-time totals' }], onChange: (next) => setIsAllTime(next === 'all') }}
					filters={isAllTime ? { groups: filterGroups, onApply: handleApplyFilters, title: 'Analytics filters' } : { groups: periodGroups, onApply: handleApplyPeriod, title: 'Period' }}
					resultSummary={!isAllTime ? PERIOD_OPTIONS.find((option) => option.value === period)?.label : hasLoaded ? `${metrics.length} of ${snapshot.metrics.length} metrics` : undefined}
				/>
			}
		>
			{!isAllTime ? (
				<View style={{ gap: space.xl }}>
					{period === 'custom' ? (
						<View style={{ gap: space.md }}>
							<DateTimeField label="From" mode="date" placeholder="Choose the first day" value={firstDay} onChange={setFirstDay} maximumDate={new Date()} />
							<DateTimeField label="To" mode="date" placeholder="Choose the last day" value={lastDay} onChange={setLastDay} maximumDate={new Date()} />
							{!range ? <Text style={[type.body, { color: colors.mutedText }]}>{firstDay && lastDay ? 'The last day must be on or after the first day.' : 'Choose both days to see the numbers.'}</Text> : null}
						</View>
					) : null}
					{range ? <AnalyticsRangeReport key={`${range.start.getTime()}-${range.end.getTime()}`} range={range} /> : null}
				</View>
			) : <View style={{ gap: space.xl }}>
				{error ? <AdminState kind="inlineError" message={error} onRetry={() => void load(true)} retrying={refreshing} /> : null}
				<AdminStatCard
					label="Tracked platform activity"
					value={totalActivity.toLocaleString()}
					hint={domain === 'all' ? 'Every domain. Pull down to refresh.' : `${DOMAIN_LABELS[domain]} only`}
					icon="activity"
				/>
				<AdminStatGrid>
					{metrics.map((metric) => (
						<AdminStatCard
							key={metric.id}
							label={metric.label}
							value={metric.count.toLocaleString()}
							hint={DOMAIN_LABELS[metric.domain]}
							icon={DOMAIN_ICONS[metric.domain]}
						/>
					))}
				</AdminStatGrid>
				{snapshot.unavailableCollections.length ? (
					<AdminSection tone="pending" title="Some totals are missing">
						<Text style={[type.body, { color: pending.text }]}>
							These collections could not be counted: {snapshot.unavailableCollections.join(', ')}.
						</Text>
					</AdminSection>
				) : null}
			</View>}
		</AdminScreen>
	);
}
