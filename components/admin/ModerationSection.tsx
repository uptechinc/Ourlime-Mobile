import { useCallback, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { toast } from 'sonner-native';
import AdminScreen, { type AdminScreenState } from '@/components/admin/AdminScreen';
import AdminToolbar, { type AdminToolbarProps } from '@/components/admin/AdminToolbar';
import AdminListRow from '@/components/admin/AdminListRow';
import AdminState from '@/components/admin/AdminState';
import AdminButton from '@/components/admin/AdminButton';
import AdminDialog from '@/components/admin/AdminDialog';
import { AdminReasonField } from '@/components/admin/AdminReviewCard';
import AdminDeletedContentPanel, { useDeletedContent } from '@/components/admin/AdminDeletedContentPanel';
import AdminBulkDeletionPanel from '@/components/admin/AdminBulkDeletionPanel';
import AdminAppointmentResolutionsWorkspace from '@/components/admin/AdminAppointmentResolutionsWorkspace';
import AdminRatingAppealsWorkspace from '@/components/admin/ratings/AdminRatingAppealsWorkspace';
import AdminRatingPolicyWorkspace from '@/components/admin/ratings/AdminRatingPolicyWorkspace';
import MobileAdminExportModal from '@/components/admin/MobileAdminExportModal';
import { REPORT_EXPORT_COLUMNS } from '@/lib/helpers/adminExportColumns';
import { useEHubFeatures } from '@/lib/hooks/ehub/useEHubFeatures';
import AdminRatingsModerationPanel, { useRatingModeration } from '@/components/admin/AdminRatingsModerationPanel';
import { readSingleFilter, type FilterGroup, type FilterValues } from '@/components/ui/FilterSheet';
import { AdminModerationService, type AdminModerationReport, type AdminReportFilter } from '@/lib/services/AdminModerationService';
import { OPEN_REPORT_STATUSES } from '@/lib/services/PendingApprovalsRules';
import { adminContentService } from '@/lib/services/AdminContentService';
import type { ContentAppealRecord } from '@/lib/types/adminContent';
import { getAdminTone, radius, space, type, type AdminToneName } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { settleAll } from '@/lib/utils/settleAll';
import { interactionFeedbackService } from '@/lib/services/InteractionFeedbackService';
import { resolveAdminDateRange, type AdminDateRange } from '@/components/admin/AdminFilterSheet';
import { matchesQuery } from '@/lib/helpers/listSort';
import {
	APPEAL_SORT_OPTIONS,
	DEFAULT_APPEAL_SORT,
	DEFAULT_REPORT_SORT,
	REPORT_SORT_OPTIONS,
	filterReports,
	readSortValue,
	sortAppeals,
	sortReports,
	toSortGroupOptions,
	type AppealSortValue,
	type ReportSortValue,
} from '@/lib/helpers/adminSafetySort';

const moderationService = AdminModerationService.getInstance();

const STATUS_FILTERS: readonly AdminReportFilter[] = ['waiting', 'all', 'pending', 'under_review', 'awaiting_info', 'escalated', 'reopened', 'appealed', 'appeal_under_review', 'action_taken', 'resolved', 'dismissed', 'other'];
const SEVERITY_FILTERS = ['all', 'low', 'medium', 'high', 'critical'] as const;

type ModerationTab = 'reports' | 'appeals' | 'deleted' | 'ratings';
const MODERATION_TABS: readonly ModerationTab[] = ['reports', 'appeals', 'deleted', 'ratings'];
const isModerationTab = (value: string | undefined): value is ModerationTab => MODERATION_TABS.some((tab) => tab === value);

const toFilterLabel = (value: string, allLabel: string): string => {
	if (value === 'all') return allLabel;
	if (value === 'waiting') return 'Waiting for review';
	if (value === 'other') return 'Other status';
	const words = value.replaceAll('_', ' ');
	return words.charAt(0).toUpperCase() + words.slice(1);
};

const severityTone = (severity: AdminModerationReport['severity']): AdminToneName =>
	severity === 'critical' || severity === 'high' ? 'danger' : severity === 'medium' ? 'pending' : 'neutral';

type LoadMode = 'initial' | 'refresh' | 'silent';

/**
 * Moderation screen (/admin/moderation): Reports, Appeals, Deleted and Ratings (E-Hub service ratings and product
 * reviews) as segments. The overflow menu opens the rest as /admin/moderation?view=bulk, rating-appeals, rating-policy or
 * appointments, because a phone has no room for more segments.
 * `?tab=reports|appeals|deleted|ratings` picks the starting segment.
 */
export default function ModerationSection() {
	const { view, tab } = useLocalSearchParams<{ view?: string; tab?: string }>();
	if (view === 'bulk') return <AdminBulkDeletionPanel />;
	if (view === 'rating-appeals') return <AdminRatingAppealsWorkspace />;
	if (view === 'rating-policy') return <AdminRatingPolicyWorkspace />;
	if (view === 'appointments') return <AdminAppointmentResolutionsWorkspace />;
	return <ModerationQueues initialTab={isModerationTab(tab) ? tab : 'reports'} />;
}

function ModerationQueues({ initialTab }: { initialTab: ModerationTab }) {
	const router = useRouter();
	const [activeTab, setActiveTab] = useState<ModerationTab>(initialTab);
	const [reports, setReports] = useState<AdminModerationReport[]>([]);
	const [reportCursor, setReportCursor] = useState<string | null>(null);
	const [loadingMore, setLoadingMore] = useState(false);
	const [appeals, setAppeals] = useState<ContentAppealRecord[]>([]);
	const [search, setSearch] = useState('');
	const [status, setStatus] = useState<AdminReportFilter>('waiting');
	const [severity, setSeverity] = useState<(typeof SEVERITY_FILTERS)[number]>('all');
	const [contentType, setContentType] = useState('all');
	const [reportDateRange, setReportDateRange] = useState<AdminDateRange>({ preset: 'all' });
	const [reportSort, setReportSort] = useState<ReportSortValue>(DEFAULT_REPORT_SORT);
	const [appealSearch, setAppealSearch] = useState('');
	const [appealType, setAppealType] = useState('all');
	const [appealSort, setAppealSort] = useState<AppealSortValue>(DEFAULT_APPEAL_SORT);
	const [loading, setLoading] = useState(true);
	const [refreshing, setRefreshing] = useState(false);
	const [reportsError, setReportsError] = useState<string | null>(null);
	const [appealsError, setAppealsError] = useState<string | null>(null);
	const [reviewingAppealId, setReviewingAppealId] = useState<string | null>(null);
	const [expandedAppealId, setExpandedAppealId] = useState<string | null>(null);
	const { reviewId } = useLocalSearchParams<{ reviewId?: string }>();
	const [decisionTarget, setDecisionTarget] = useState<ContentAppealRecord | null>(null);
	const [decision, setDecision] = useState<'approved' | 'rejected'>('rejected');
	const [reviewNote, setReviewNote] = useState('');
	const [rejectError, setRejectError] = useState<string | null>(null);
	const hasFocusedRef = useRef(false);
	/** Ignores an older load's response so it cannot overwrite a newer one. */
	const loadRequestRef = useRef(0);
	/** Synchronous double-submit guard for appeal decisions (state updates land a frame later). */
	const reviewingRef = useRef(false);
	const deleted = useDeletedContent(activeTab === 'deleted');
	const ratings = useRatingModeration(activeTab === 'ratings');
	const { features } = useEHubFeatures();
	const [exportOpen, setExportOpen] = useState(false);

	// Content types offered are the ones in the loaded reports, so the filter never shows an empty choice.
	const reportContentTypes = useMemo(() => Array.from(new Set(reports.map((report) => report.contentType).filter(Boolean))).sort(), [reports]);
	const appealContentTypes = useMemo(() => Array.from(new Set(appeals.map((appeal) => appeal.contentType).filter(Boolean))).sort(), [appeals]);
	const filterGroups: FilterGroup[] = [
		{ key: 'status', label: 'Status', options: STATUS_FILTERS.map((filter) => ({ value: filter, label: toFilterLabel(filter, 'Any status') })), value: status, defaultValue: 'all' },
		{ key: 'severity', label: 'Severity', options: SEVERITY_FILTERS.map((filter) => ({ value: filter, label: toFilterLabel(filter, 'Any severity') })), value: severity, defaultValue: 'all' },
		{ key: 'type', label: 'Content type', options: [{ value: 'all', label: 'Any type' }, ...reportContentTypes.map((value) => ({ value, label: toFilterLabel(value, '') }))], value: contentType, defaultValue: 'all' },
		{ key: 'sort', label: 'Sort by', options: toSortGroupOptions(REPORT_SORT_OPTIONS), value: reportSort, defaultValue: DEFAULT_REPORT_SORT },
	];
	const handleApplyFilters = (values: FilterValues): void => {
		setStatus(STATUS_FILTERS.find((filter) => filter === readSingleFilter(values, 'status')) ?? 'all');
		setSeverity(SEVERITY_FILTERS.find((filter) => filter === readSingleFilter(values, 'severity')) ?? 'all');
		setContentType(reportContentTypes.find((value) => value === readSingleFilter(values, 'type')) ?? 'all');
		setReportSort(readSortValue(REPORT_SORT_OPTIONS, readSingleFilter(values, 'sort'), DEFAULT_REPORT_SORT));
	};
	const handleClearReportFilters = () => {
		setSearch('');
		setStatus('all');
		setSeverity('all');
		setContentType('all');
		setReportDateRange({ preset: 'all' });
		setReportSort(DEFAULT_REPORT_SORT);
	};
	const appealFilterGroups: FilterGroup[] = [
		{ key: 'type', label: 'Content type', options: [{ value: 'all', label: 'Any type' }, ...appealContentTypes.map((value) => ({ value, label: toFilterLabel(value, '') }))], value: appealType, defaultValue: 'all' },
		{ key: 'sort', label: 'Sort by', options: toSortGroupOptions(APPEAL_SORT_OPTIONS), value: appealSort, defaultValue: DEFAULT_APPEAL_SORT },
	];
	const handleApplyAppealFilters = (values: FilterValues): void => {
		setAppealType(appealContentTypes.find((value) => value === readSingleFilter(values, 'type')) ?? 'all');
		setAppealSort(readSortValue(APPEAL_SORT_OPTIONS, readSingleFilter(values, 'sort'), DEFAULT_APPEAL_SORT));
	};
	const handleClearAppealFilters = () => {
		setAppealSearch('');
		setAppealType('all');
		setAppealSort(DEFAULT_APPEAL_SORT);
	};

	/** 'silent' refreshes on return to the screen (e.g. after acting on a report) without the skeleton or new errors. */
	const scanAll = Boolean(search.trim() || severity !== 'all' || contentType !== 'all' || reportDateRange.preset !== 'all' || reportSort !== DEFAULT_REPORT_SORT || status === 'other');
	const load = useCallback(async (mode: LoadMode = 'initial') => {
		const requestId = loadRequestRef.current + 1;
		loadRequestRef.current = requestId;
		if (mode === 'initial') setLoading(true);
		if (mode === 'refresh') setRefreshing(true);
		try {
			// One source failing must not hide the other, and must never be swallowed.
			const loadReports = async () => {
				let page = await moderationService.fetchReportPage(status);
				const items = [...page.items];
				while (scanAll && page.nextCursor && requestId === loadRequestRef.current) {
					page = await moderationService.fetchReportPage(status, page.nextCursor);
					items.push(...page.items);
				}
				return { ...page, items };
			};
			const [reportsResult, appealsResult] = await settleAll([loadReports(), adminContentService.getPendingAppeals()]);
			if (loadRequestRef.current !== requestId) return;
			if (reportsResult.status === 'fulfilled') {
				setReports(reportsResult.value.items);
				setReportCursor(reportsResult.value.nextCursor);
				setReportsError(null);
			} else {
				console.error('[ModerationSection.load] Error:', reportsResult.reason instanceof Error ? reportsResult.reason.message : reportsResult.reason);
				// A failed background refresh keeps what is already on screen and says nothing new.
				if (mode !== 'silent') setReportsError(reportsResult.reason instanceof Error ? `Reports: ${reportsResult.reason.message}` : 'Reports could not be loaded.');
			}
			if (appealsResult.status === 'fulfilled') {
				setAppeals(appealsResult.value);
				setAppealsError(null);
			} else {
				console.error('[ModerationSection.load] Error:', appealsResult.reason instanceof Error ? appealsResult.reason.message : appealsResult.reason);
				if (mode !== 'silent') setAppealsError(appealsResult.reason instanceof Error ? `Appeals: ${appealsResult.reason.message}` : 'Appeals could not be loaded.');
			}
		} finally {
			if (loadRequestRef.current === requestId) {
				setLoading(false);
				setRefreshing(false);
			}
		}
	}, [status, scanAll]);

	const handleLoadMoreReports = async () => {
		if (!reportCursor || loadingMore) return;
		const generation = loadRequestRef.current;
		setLoadingMore(true);
		try {
			const page = await moderationService.fetchReportPage(status, reportCursor);
			if (generation !== loadRequestRef.current) return;
			setReports(previous => [...previous, ...page.items.filter(report => !previous.some(existing => existing.id === report.id))]);
			setReportCursor(page.nextCursor);
		} catch (failure: unknown) {
			toast.error(failure instanceof Error ? failure.message : 'More reports could not be loaded.');
		} finally { setLoadingMore(false); }
	};

	useFocusEffect(
		useCallback(() => {
			void load(hasFocusedRef.current ? 'silent' : 'initial');
			hasFocusedRef.current = true;
		}, [load])
	);

	const handleReviewAppeal = async (appeal: ContentAppealRecord, decision: 'approved' | 'rejected', note: string): Promise<boolean> => {
		if (reviewingRef.current) return false;
		reviewingRef.current = true;
		setReviewingAppealId(appeal.id);
		try {
			void interactionFeedbackService.play('post');
			const res = await adminContentService.reviewAppeal(appeal.id, decision, note);
			if (!res.success) throw new Error(res.error || 'Failed to update appeal');
			void interactionFeedbackService.play('success');
			setAppeals((prev) => prev.filter((item) => item.id !== appeal.id));
			toast.success(decision === 'approved' ? 'Appeal approved and content restored.' : 'Appeal rejected.');
			return true;
		} catch (err: unknown) {
			console.error('[ModerationSection.handleReviewAppeal] Error:', err instanceof Error ? err.message : err);
			void interactionFeedbackService.play('warning');
			const message = err instanceof Error ? err.message : 'Failed to review appeal';
			setRejectError(message);
			return false;
		} finally {
			reviewingRef.current = false;
			setReviewingAppealId(null);
		}
	};

	const handleOpenDecision = (appeal: ContentAppealRecord, nextDecision: 'approved' | 'rejected') => {
		setDecisionTarget(appeal);
		setDecision(nextDecision);
		setReviewNote('');
		setRejectError(null);
	};
	const handleConfirmDecision = async () => {
		if (!decisionTarget || !reviewNote.trim()) return;
		setRejectError(null);
		const done = await handleReviewAppeal(decisionTarget, decision, reviewNote.trim());
		if (done) setDecisionTarget(null);
	};

	// The service loads the newest 100 reports; search, filters and sorting cover those.
	const visibleReports = useMemo(() => {
		const { startDate, endDate } = resolveAdminDateRange(reportDateRange);
		const scoped = status === 'waiting' ? reports.filter(report => OPEN_REPORT_STATUSES.some(openStatus => openStatus === report.status)) : reports;
		return sortReports(filterReports(scoped, { query: search, status: status === 'waiting' ? 'all' : status, severity, contentType, startDate, endDate }), reportSort);
	}, [contentType, reportDateRange, reportSort, reports, search, severity, status]);
	const isReportFiltered = Boolean(search.trim()) || status !== 'all' || severity !== 'all' || contentType !== 'all' || reportDateRange.preset !== 'all';

	const visibleAppeals = useMemo(() => sortAppeals(appeals.filter((appeal) =>
		(!reviewId || appeal.id === reviewId) && (appealType === 'all' || appeal.contentType === appealType)
		&& matchesQuery(appealSearch, appeal.authorName, appeal.authorEmail, appeal.authorId, appeal.contentId, appeal.deletionReason, appeal.appealReason)), appealSort), [appealSearch, appealSort, appealType, appeals, reviewId]);

	const handleRefresh = (): Promise<void> => (activeTab === 'deleted' ? deleted.reload('refresh') : activeTab === 'ratings' ? ratings.reload('refresh') : load('refresh'));

	const toolbarProps: AdminToolbarProps = {
		segments: {
			value: activeTab,
			options: [
				// Four segments share a phone's width, so the counts live in each tab's result summary instead.
				{ value: 'reports', label: 'Reports' },
				{ value: 'appeals', label: 'Appeals' },
				{ value: 'deleted', label: 'Deleted' },
				{ value: 'ratings', label: 'Ratings' },
			],
			onChange: (next) => {
				if (isModerationTab(next)) setActiveTab(next);
			},
		},
	};
	if (activeTab === 'reports') {
		toolbarProps.search = { value: search, placeholder: 'Search reports, people, content IDs', onChange: setSearch };
		toolbarProps.filters = { groups: filterGroups, onApply: handleApplyFilters, title: 'Filter reports', dateRange: { value: reportDateRange, onChange: setReportDateRange, label: 'Date reported' } };
		toolbarProps.resultSummary = loading ? undefined : `${visibleReports.length} of ${reports.length} ${reportCursor ? 'loaded ' : ''}reports`;
	} else if (activeTab === 'deleted') {
		toolbarProps.search = { value: deleted.searchQuery, placeholder: 'Search title, reason, user, or content ID', onChange: deleted.setSearchQuery };
		toolbarProps.filters = { groups: deleted.filterGroups, onApply: deleted.applyFilters, title: 'Filter deleted content', dateRange: deleted.dateRange };
		toolbarProps.resultSummary = deleted.loading ? undefined : `${deleted.filteredRecords.length} of ${deleted.records.length} deletions`;
	} else if (activeTab === 'ratings') {
		toolbarProps.search = { value: ratings.searchQuery, placeholder: 'Search reviewer, comment, provider or product', onChange: ratings.setSearchQuery };
		toolbarProps.filters = { groups: ratings.filterGroups, onApply: ratings.applyFilters, title: 'Filter ratings', dateRange: ratings.dateRange };
		toolbarProps.resultSummary = ratings.loading ? undefined : `${ratings.filteredReviews.length} of ${ratings.reviews.length} ratings`;
	} else {
		toolbarProps.search = { value: appealSearch, placeholder: 'Search author, reason or content ID', onChange: setAppealSearch };
		toolbarProps.filters = { groups: appealFilterGroups, onApply: handleApplyAppealFilters, title: 'Filter appeals' };
		toolbarProps.resultSummary = loading ? undefined : `${visibleAppeals.length} of ${appeals.length} pending ${appeals.length === 1 ? 'appeal' : 'appeals'}`;
	}

	const isTabLoading = activeTab === 'deleted' ? deleted.loading : activeTab === 'ratings' ? ratings.loading : loading;
	const screenState: AdminScreenState = isTabLoading ? { kind: 'loading', variant: 'list' } : { kind: 'ready' };

	const renderReports = () => (
		<View style={{ gap: space.md }}>
			{reportsError ? <AdminState kind="inlineError" message={reportsError} onRetry={() => void load('refresh')} retrying={refreshing} /> : null}
			{visibleReports.length ? (
				<View style={{ gap: space.sm }}>
					{visibleReports.map((report) => (
						<AdminListRow
							key={report.id}
							title={report.reason}
							subtitle={`${report.contentType} · reported by ${report.reporterName}`}
							// The member the report is about; the reported content itself only opens in the report detail.
							leading={report.reportedUserId ? { kind: 'avatar', name: report.contentType, userId: report.reportedUserId } : { kind: 'icon', name: 'flag', tone: severityTone(report.severity) }}
							meta={[toFilterLabel(report.status, ''), report.createdAtMs ? new Date(report.createdAtMs).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''].filter(Boolean).join(' · ')}
							status={{ label: report.severity, tone: severityTone(report.severity) }}
							onPress={() => router.push({ pathname: '/admin/reports/[reportId]', params: { reportId: report.id } })}
							accessibilityHint="Opens the report"
						/>
					))}
				</View>
			) : reports.length && isReportFiltered ? (
				<AdminState kind="empty" title="" filtered onClearFilters={handleClearReportFilters} />
			) : reportsError ? null : (
				<AdminState kind="empty" icon="shield" title="No reports" description="New member reports appear here." />
			)}
			{reportCursor ? <AdminButton label="Load more reports" icon="chevron-down" busy={loadingMore} onPress={() => void handleLoadMoreReports()} /> : null}
		</View>
	);

	const renderAppeals = () => (
		<View style={{ gap: space.md }}>
			{appealsError ? <AdminState kind="inlineError" message={appealsError} onRetry={() => void load('refresh')} retrying={refreshing} /> : null}
			{visibleAppeals.length ? (
				<View style={{ gap: space.sm }}>
					{visibleAppeals.map((appeal) => {
						const isExpanded = expandedAppealId === appeal.id || reviewId === appeal.id;
						const isReviewing = reviewingAppealId === appeal.id;
						return (
							<View key={appeal.id} style={{ gap: space.xs }}>
								<AdminListRow
									title={`${toFilterLabel(appeal.contentType, '')} appeal`}
									subtitle={`By ${appeal.authorName || appeal.authorId}`}
									meta={`Deleted for: ${appeal.deletionReason}`}
									leading={appeal.authorId ? { kind: 'avatar', name: appeal.authorName || 'Member', userId: appeal.authorId } : { kind: 'icon', name: 'rotate-ccw', tone: 'pending' }}
									onPress={() => setExpandedAppealId(isExpanded ? null : appeal.id)}
									accessibilityHint={isExpanded ? 'Hides the appeal text' : 'Shows the appeal text'}
									inlineAction={{
										key: 'approve',
										label: 'Approve & restore',
										icon: 'check',
										tone: 'positive',
										busy: isReviewing && Boolean(decisionTarget),
										disabled: Boolean(reviewingAppealId),
										onPress: () => handleOpenDecision(appeal, 'approved'),
									}}
									overflowActions={[
										{
											key: 'reject',
											label: 'Reject appeal',
											icon: 'x-circle',
											tone: 'danger',
											disabled: Boolean(reviewingAppealId),
											onPress: () => {
												handleOpenDecision(appeal, 'rejected');
											},
										},
									]}
								/>
								{isExpanded ? <AppealDetail appeal={appeal} /> : null}
							</View>
						);
					})}
				</View>
			) : appeals.length ? (
				<AdminState kind="empty" title="" filtered onClearFilters={handleClearAppealFilters} />
			) : appealsError ? null : (
				<AdminState kind="empty" icon="check-circle" title="No pending appeals" description="All content restoration appeals have been reviewed." />
			)}
		</View>
	);

	return (
		<AdminScreen
			title="Moderation"
			subtitle="Reports, appeals and ratings"
			state={screenState}
			onRefresh={handleRefresh}
			refreshing={activeTab === 'deleted' ? deleted.refreshing : activeTab === 'ratings' ? ratings.refreshing : refreshing}
			toolbar={<AdminToolbar {...toolbarProps} />}
			overflowActions={[
				...(activeTab === 'reports' ? [{ key: 'export', label: 'Export reports', icon: 'download' as const, description: `${visibleReports.length} loaded reports in this view`, onPress: () => setExportOpen(true) }] : []),
				{ key: 'rating-appeals', label: 'Rating appeals', icon: 'star', description: 'Hidden ratings and seller replies', onPress: () => router.push({ pathname: '/admin/moderation', params: { view: 'rating-appeals' } } as Href) },
				...(features.missedAppointmentResolution
					? [{ key: 'appointments', label: 'Missed appointments', icon: 'calendar' as const, description: 'Decide what happened', onPress: () => router.push({ pathname: '/admin/moderation', params: { view: 'appointments' } } as Href) }]
					: []),
				{
					key: 'bulk',
					label: 'Bulk delete',
					icon: 'trash-2',
					description: 'Delete many items of one type',
					onPress: () => router.push({ pathname: '/admin/moderation', params: { view: 'bulk' } } as Href),
				},
			]}
		>
			{activeTab === 'deleted' ? (
				<AdminDeletedContentPanel controller={deleted} />
			) : activeTab === 'ratings' ? (
				<AdminRatingsModerationPanel controller={ratings} />
			) : activeTab === 'appeals' ? renderAppeals() : renderReports()}

			<MobileAdminExportModal visible={exportOpen} onClose={() => setExportOpen(false)} filename="reports" title="Reports" columns={REPORT_EXPORT_COLUMNS} data={visibleReports} periodLabel={`${visibleReports.length} loaded reports with the current filters`} sheetName="Reports" />

			<AdminDialog
				visible={Boolean(decisionTarget)}
				tone={decision === 'approved' ? 'positive' : 'danger'}
				icon={decision === 'approved' ? 'check' : 'x-circle'}
				title={decision === 'approved' ? 'Approve and restore content?' : 'Reject this appeal?'}
				description={decision === 'approved' ? 'The content will be restored.' : 'The content will stay deleted.'}
				confirmLabel={decision === 'approved' ? 'Approve & restore' : 'Reject'}
				confirmDisabled={!reviewNote.trim()}
				busy={Boolean(reviewingAppealId)}
				onConfirm={() => void handleConfirmDecision()}
				onClose={() => setDecisionTarget(null)}
			>
				<AdminReasonField label="Review note" value={reviewNote} onChangeText={setReviewNote} editable={!reviewingAppealId} />
				{rejectError ? <AdminState kind="inlineError" message={rejectError} /> : null}
			</AdminDialog>
		</AdminScreen>
	);
}

/** The expanded part of an appeal row: the user's explanation and the original deletion reason. */
function AppealDetail({ appeal }: { appeal: ContentAppealRecord }) {
	const { colors } = useAppTheme();
	const danger = getAdminTone(colors, 'danger');
	return (
		<View
			style={{ gap: space.sm, padding: space.lg, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}
		>
			<View style={{ gap: space.xs }}>
				<Text style={[type.label, { color: colors.mutedText }]}>Appeal explanation</Text>
				<Text selectable style={[type.body, { color: colors.text }]}>
					“{appeal.appealReason}”
				</Text>
			</View>
			<View style={{ gap: space.xs }}>
				<Text style={[type.label, { color: colors.mutedText }]}>Original deletion reason</Text>
				<Text selectable style={[type.body, { color: danger.text }]}>
					{appeal.deletionReason}
				</Text>
			</View>
			<Text selectable style={[type.meta, { color: colors.mutedText }]}>
				Author {appeal.authorName ? `${appeal.authorName} · ` : ''}
				{appeal.authorId} · Content {appeal.contentId}
			</Text>
		</View>
	);
}
