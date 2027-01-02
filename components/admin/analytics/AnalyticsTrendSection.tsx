import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import AdminSection from '@/components/admin/AdminSection';
import AdminState from '@/components/admin/AdminState';
import AdminToolbar from '@/components/admin/AdminToolbar';
import { getAdminTone, radius, space, type } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { adminAnalyticsService } from '@/lib/services/AdminAnalyticsService';
import type { AdminAnalyticsTrend, AnalyticsRange } from '@/lib/types/adminAnalytics';

type Signal = 'members' | 'content' | 'engagement' | 'pageViews';
const SIGNAL_LABELS: { readonly [signal in Signal]: string } = { members: 'Members', content: 'Posts', engagement: 'Comments', pageViews: 'Views' };
const SIGNAL_DESCRIPTIONS: { readonly [signal in Signal]: string } = {
	members: 'New members',
	content: 'Feed posts and community posts',
	engagement: 'Comments on community posts',
	pageViews: 'Website page views',
};
const CHART_HEIGHT = 140;
const isSignal = (value: string): value is Signal => value in SIGNAL_LABELS;

/** One bar for each step of the period. The labels name the first, the busiest and the last step. */
function TrendBars({ trend, signal }: { trend: AdminAnalyticsTrend; signal: Signal }) {
	const { colors } = useAppTheme();
	const bar = getAdminTone(colors, 'positive');
	const { points } = trend;
	const highest = Math.max(0, ...points.map((point) => point[signal]));
	const total = points.reduce((sum, point) => sum + point[signal], 0);
	const busiest = points.find((point) => point[signal] === highest);
	if (!points.length || highest === 0) return <Text style={[type.body, { color: colors.mutedText }]}>Nothing in this period.</Text>;
	const summary = `${SIGNAL_DESCRIPTIONS[signal]}: ${total.toLocaleString()} in total. Most at ${busiest?.label ?? ''}, with ${highest.toLocaleString()}.`;
	return (
		<View style={{ gap: space.sm }}>
			<Text style={[type.body, { color: colors.text }]}>{summary}</Text>
			<View accessible accessibilityRole="image" accessibilityLabel={summary} style={{ height: CHART_HEIGHT, flexDirection: 'row', alignItems: 'flex-end', gap: points.length > 45 ? 1 : 2, borderBottomWidth: 1, borderBottomColor: colors.border }}>
				{points.map((point) => (
					<View key={point.bucket} style={{ flex: 1, height: point[signal] ? Math.max(2, (point[signal] / highest) * CHART_HEIGHT) : 0, borderTopLeftRadius: 2, borderTopRightRadius: 2, backgroundColor: bar.text }} />
				))}
			</View>
			<View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
				<Text style={[type.meta, { color: colors.mutedText }]}>{points[0].label}</Text>
				<Text style={[type.meta, { color: colors.mutedText }]}>{points[points.length - 1].label}</Text>
			</View>
		</View>
	);
}

function TrendBody({ range }: { range: AnalyticsRange }) {
	const { colors } = useAppTheme();
	const [trend, setTrend] = useState<AdminAnalyticsTrend | null>(null);
	const [signal, setSignal] = useState<Signal>('members');
	const [error, setError] = useState('');
	const mountedRef = useRef(true);

	const load = useCallback(async (): Promise<void> => {
		setError('');
		try {
			const loaded = await adminAnalyticsService.fetchTrend(range);
			if (mountedRef.current) setTrend(loaded);
		} catch (loadError: unknown) {
			console.error('[AnalyticsTrendSection.load] Error:', loadError instanceof Error ? loadError.message : loadError);
			if (mountedRef.current) setError('The chart could not be loaded.');
		}
	}, [range]);
	useEffect(() => {
		mountedRef.current = true;
		void load();
		return () => { mountedRef.current = false; };
	}, [load]);

	if (error) return <AdminState kind="inlineError" message={error} onRetry={() => void load()} />;
	if (!trend) return <ActivityIndicator color={colors.accent} accessibilityLabel="Loading the chart" />;
	return (
		<View style={{ gap: space.lg }}>
			<AdminToolbar
				segments={{
					value: signal,
					options: (Object.keys(SIGNAL_LABELS) as Signal[]).map((option) => ({ value: option, label: SIGNAL_LABELS[option] })),
					onChange: (next) => { if (isSignal(next)) setSignal(next); },
				}}
			/>
			<TrendBars trend={trend} signal={signal} />
			{trend.topRoutes.length ? (
				<View style={{ gap: space.sm }}>
					<Text style={[type.label, { color: colors.mutedText }]}>Most visited pages</Text>
					{trend.topRoutes.map((route) => (
						<View key={route.route} style={{ flexDirection: 'row', gap: space.md, paddingVertical: space.xs, borderRadius: radius.sm }}>
							<Text numberOfLines={1} style={[type.body, { flex: 1, color: colors.text }]}>{route.route}</Text>
							<Text style={[type.bodyStrong, { color: colors.text }]}>{route.views.toLocaleString()}</Text>
						</View>
					))}
				</View>
			) : null}
			{trend.isSampled ? <Text style={[type.meta, { color: colors.mutedText }]}>Only the newest 5,000 page views of this period are shown here.</Text> : null}
			{trend.isPartial ? <Text style={[type.meta, { color: colors.warningText }]}>Part of this could not be loaded.</Text> : null}
		</View>
	);
}

/** Collapsed by default: it reads many records, so it loads only when opened. */
export default function AnalyticsTrendSection({ range }: { range: AnalyticsRange }) {
	return (
		<AdminSection title="Activity over time" description="Chart and most visited pages" collapsible={{ initiallyOpen: false }}>
			<TrendBody range={range} />
		</AdminSection>
	);
}
