import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import AdminListRow from '@/components/admin/AdminListRow';
import AdminScreen, { type AdminScreenState } from '@/components/admin/AdminScreen';
import AdminState from '@/components/admin/AdminState';
import AdminToolbar from '@/components/admin/AdminToolbar';
import { space, type AdminToneName } from '@/lib/admin/adminTokens';
import { adminEHubService, type EHubReportContentType } from '@/lib/services/AdminEHubService';
import type { AdminModerationReport, AdminReportStatus } from '@/lib/services/AdminModerationService';

type StatusView = 'open' | 'closed';

const KIND_LABELS: { [kind in EHubReportContentType]: string } = { ehub_product: 'Product', ehub_store: 'Storefront', ehub_provider: 'Provider' };
const OPEN_STATUSES: readonly AdminReportStatus[] = ['pending', 'under_review', 'awaiting_info', 'escalated', 'reopened', 'appealed', 'appeal_under_review'];
const STATUS_LABELS: { [status in AdminReportStatus]: string } = {
	pending: 'Pending', under_review: 'Under review', action_taken: 'Action taken', resolved: 'Resolved', dismissed: 'Dismissed', escalated: 'Escalated', awaiting_info: 'Awaiting information', reopened: 'Reopened', appealed: 'Appealed', appeal_under_review: 'Appeal under review', other: 'Other',
};
const STATUS_TONES: { [status in AdminReportStatus]: AdminToneName } = {
	pending: 'pending', under_review: 'pending', action_taken: 'positive', resolved: 'positive', dismissed: 'neutral', escalated: 'danger', awaiting_info: 'pending', reopened: 'pending', appealed: 'pending', appeal_under_review: 'pending', other: 'neutral',
};

const snapshotTitle = (report: AdminModerationReport): string => {
	const title = report.targetSnapshot && typeof report.targetSnapshot.title === 'string' ? report.targetSnapshot.title : '';
	return title || `${KIND_LABELS[report.contentType as EHubReportContentType] ?? 'E-Hub'} ${report.targetId}`;
};

/**
 * E-Hub reports for administrators: products, storefronts and providers members reported. Each row opens the shared
 * report screen, where "Take down" hides the listing and stops the seller publishing it again.
 */
export default function AdminEHubReportsWorkspace() {
	const router = useRouter();
	const [reports, setReports] = useState<AdminModerationReport[]>([]);
	const [view, setView] = useState<StatusView>('open');
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [error, setError] = useState('');
	const requestRef = useRef(0);

	const load = useCallback(async (mode: 'initial' | 'refresh'): Promise<void> => {
		const requestId = requestRef.current + 1;
		requestRef.current = requestId;
		if (mode === 'refresh') setRefreshing(true); else setLoading(true);
		setError('');
		try {
			const loaded = await adminEHubService.listEHubReports();
			if (requestRef.current === requestId) setReports(loaded);
		} catch (loadError: unknown) {
			console.error('[AdminEHubReportsWorkspace.load] Error:', loadError instanceof Error ? loadError.message : 'Unknown error');
			if (requestRef.current === requestId) setError(loadError instanceof Error ? loadError.message : 'E-Hub reports could not be loaded.');
		} finally {
			if (requestRef.current === requestId) { setLoading(false); setRefreshing(false); }
		}
	}, []);

	useEffect(() => { void load('initial'); }, [load]);

	const visible = useMemo(() => reports.filter((report) => (view === 'open') === OPEN_STATUSES.includes(report.status)), [reports, view]);
	const openCount = reports.filter((report) => OPEN_STATUSES.includes(report.status)).length;

	const state: AdminScreenState = loading && !reports.length ? { kind: 'loading', variant: 'list' }
		: error && !reports.length ? { kind: 'error', message: error }
			: !visible.length ? { kind: 'empty', title: view === 'open' ? 'No open E-Hub reports' : 'No closed E-Hub reports', description: 'Only the newest 100 reports are checked.', icon: 'flag' }
				: { kind: 'ready' };

	return (
		<AdminScreen
			title="E-Hub reports"
			subtitle="Reported products, storefronts and providers"
			state={state}
			refreshing={refreshing}
			onRefresh={() => load('refresh')}
			toolbar={(
				<AdminToolbar
					segments={{
						value: view,
						options: [{ value: 'open', label: 'Open', count: openCount }, { value: 'closed', label: 'Closed', count: reports.length - openCount }],
						onChange: (next) => setView(next === 'closed' ? 'closed' : 'open'),
					}}
				/>
			)}
		>
			<View style={{ gap: space.sm }}>
				{error && reports.length ? <AdminState kind="inlineError" message={error} onRetry={() => void load('refresh')} /> : null}
				{visible.map((report) => (
					<AdminListRow
						key={report.id}
						title={snapshotTitle(report)}
						subtitle={[KIND_LABELS[report.contentType as EHubReportContentType], report.reason].filter(Boolean).join(' · ')}
						meta={[report.reporterName ? `By ${report.reporterName}` : '', report.createdAtMs ? new Date(report.createdAtMs).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''].filter(Boolean).join(' · ')}
						status={{ label: STATUS_LABELS[report.status], tone: STATUS_TONES[report.status] }}
						leading={{ kind: 'icon', name: report.contentType === 'ehub_product' ? 'package' : 'shopping-bag', tone: STATUS_TONES[report.status] }}
						onPress={() => router.push({ pathname: '/admin/reports/[reportId]', params: { reportId: report.id } })}
						accessibilityHint="Opens the report"
					/>
				))}
			</View>
		</AdminScreen>
	);
}
