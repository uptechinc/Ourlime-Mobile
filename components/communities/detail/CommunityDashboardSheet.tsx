import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
	ActivityIndicator,
	ScrollView,
	Text,
	TextInput,
	TouchableOpacity,
	View,
} from 'react-native';
import Modal from '@/components/ui/SafeAreaModal';
import {
	Activity,
	AlertCircle,
	BarChart3,
	CheckCircle2,
	ChevronRight,
	Flag,
	RefreshCw,
	Search,
	Settings2,
	Shield,
	Users,
	X,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { filterReportGroups, groupCommunityReports } from '@/lib/helpers/communityReports';
import type {
	CommunityActivityItem,
	CommunityCardModel,
	CommunityDashboardData,
	CommunityJoinRequest,
	CommunityMember,
	CommunityPage,
	CommunityReportItem,
	CommunityReportTarget,
} from '@/lib/types/community';
import type { CommunityReportAction } from '@/lib/services/CommunityDashboardService';
import type { ResourceState } from '@/lib/types/resourceState';
import UserAvatar from '@/components/ui/UserAvatar';
import SwipeDismissSurface from '@/components/ui/SwipeDismissSurface';
import CustomModal from '@/components/ui/CustomModal';
import CommunityReportGroupCard from './CommunityReportGroupCard';
import { activityInOrder } from '@/lib/helpers/communityActivity';
import { afterModalClose } from '@/lib/utils/afterModalClose';

type DashboardTab =
	| 'overview'
	| 'members'
	| 'requests'
	| 'activity'
	| 'reports';
type SheetFeedback = {
	type: 'success' | 'error';
	message: string;
};
type CommunityDashboardSheetProps = {
	visible: boolean;
	initialTab?: DashboardTab;
	community: CommunityCardModel;
	members: ResourceState<CommunityPage<CommunityMember>>;
	requests: ResourceState<CommunityPage<CommunityJoinRequest>>;
	dashboard: ResourceState<CommunityDashboardData>;
	feedbackMessage?: string | null;
	onClearFeedback?: () => void;
	onClose: () => void;
	onLoadMembers: (force?: boolean) => void;
	onLoadRequests: (force?: boolean) => void;
	onLoadDashboard: (force?: boolean) => void;
	/** Adds older posts to the activity list. */
	onLoadOlderPosts: () => Promise<void>;
	onReviewRequest: (
		request: CommunityJoinRequest,
		action: 'approve' | 'decline'
	) => Promise<void>;
	onManageMember: (member: CommunityMember) => void;
	/** The member actions, drawn inside this dashboard: an iPhone shows no dialog opened beside an open one. */
	memberActions?: ReactNode;
	/** Answers one report, or several about the same content together. */
	onModerateReports: (
		reports: CommunityReportItem[],
		action: CommunityReportAction
	) => Promise<void>;
	/** Reports a post to this Community's team; true when the viewer had already reported it. */
	onReportPost: (postId: string) => Promise<boolean>;
	/** Polls have no screen of their own: closes the dashboard on the Polls tab. */
	onOpenPolls: () => void;
	/** Web "Community Settings": closes the dashboard and opens the edit form (shown to editors only). */
	onOpenSettings?: () => void;
};

const TABS: { value: DashboardTab; label: string }[] = [
	{ value: 'overview', label: 'Overview' },
	{ value: 'members', label: 'Members' },
	{ value: 'requests', label: 'Requests' },
	{ value: 'activity', label: 'Activity' },
	{ value: 'reports', label: 'Reports' },
];

const ACTIVITY_FILTERS: { value: 'all' | CommunityActivityItem['type']; label: string }[] = [
	{ value: 'all', label: 'All' },
	{ value: 'post', label: 'Posts' },
	{ value: 'event', label: 'Events' },
	{ value: 'poll', label: 'Polls' },
];

/** Lists draw this many rows at first; "Show more" adds as many again. */
const ROWS_PER_PAGE = 30;

export default function CommunityDashboardSheet({
	visible,
	initialTab = 'overview',
	community,
	members,
	requests,
	dashboard,
	feedbackMessage,
	onClearFeedback,
	onClose,
	onLoadMembers,
	onLoadRequests,
	onLoadDashboard,
	onLoadOlderPosts,
	onReviewRequest,
	onManageMember,
	memberActions,
	onModerateReports,
	onReportPost,
	onOpenPolls,
	onOpenSettings,
}: CommunityDashboardSheetProps) {
	const router = useRouter();
	const { colors } = useAppTheme();
	const [tab, setTab] = useState<DashboardTab>('overview');
	const [search, setSearch] = useState('');
	const [statusFilter, setStatusFilter] = useState<
		'all' | CommunityReportItem['status']
	>('all');
	const [activityFilter, setActivityFilter] = useState<'all' | CommunityActivityItem['type']>('all');
	const [postToReport, setPostToReport] = useState<CommunityActivityItem | null>(null);
	const [busyId, setBusyId] = useState<string | null>(null);
	const [sheetFeedback, setSheetFeedback] = useState<SheetFeedback | null>(null);
	const [activityRows, setActivityRows] = useState(ROWS_PER_PAGE);
	const [reportRows, setReportRows] = useState(ROWS_PER_PAGE);
	const [isLoadingOlder, setIsLoadingOlder] = useState(false);

	useEffect(() => {
		if (feedbackMessage) {
			setSheetFeedback({ type: 'success', message: feedbackMessage });
			onClearFeedback?.();
		}
	}, [feedbackMessage, onClearFeedback]);

	useEffect(() => {
		if (!sheetFeedback) return;
		const timer = setTimeout(() => {
			setSheetFeedback(null);
		}, 4000);
		return () => clearTimeout(timer);
	}, [sheetFeedback]);

	useEffect(() => {
		if (!visible) return;
		setTab(initialTab);
		onLoadDashboard();
		onLoadMembers();
		onLoadRequests();
	}, [initialTab, onLoadDashboard, onLoadMembers, onLoadRequests, visible]);

	useEffect(() => {
		if (!visible) {
			setTab('overview');
			setSearch('');
			setStatusFilter('all');
			setActivityFilter('all');
			setPostToReport(null);
			setBusyId(null);
			setSheetFeedback(null);
			setActivityRows(ROWS_PER_PAGE);
			setReportRows(ROWS_PER_PAGE);
		}
	}, [visible]);

	const visibleMembers = useMemo(() => {
		const query = search.trim().toLowerCase();
		return (members.data?.items ?? []).filter(
			(member) =>
				!query ||
				`${member.firstName} ${member.lastName} ${member.userName}`
					.toLowerCase()
					.includes(query)
		);
	}, [members.data?.items, search]);
	const hasMorePosts = dashboard.data?.hasMorePosts === true;
	const areReportsTruncated = dashboard.data?.areReportsTruncated === true;
	const activities = useMemo(() => {
		const query = search.trim().toLowerCase();
		return activityInOrder(dashboard.data?.activities ?? [], hasMorePosts).filter(
			(activity) =>
				(activityFilter === 'all' || activity.type === activityFilter) &&
				(!query ||
					`${activity.title} ${activity.creatorName} ${activity.type}`
						.toLowerCase()
						.includes(query))
		);
	}, [activityFilter, dashboard.data?.activities, hasMorePosts, search]);
	const reportGroups = useMemo(
		() => filterReportGroups(groupCommunityReports(dashboard.data?.reports ?? []), statusFilter, search),
		[dashboard.data?.reports, search, statusFilter]
	);

	const runRequest = async (
		request: CommunityJoinRequest,
		action: 'approve' | 'decline'
	): Promise<void> => {
		setBusyId(`${request.requestId}:${action}`);
		const targetName =
			`${request.firstName} ${request.lastName}`.trim() || request.userName;
		try {
			await onReviewRequest(request, action);
			setSheetFeedback({
				type: 'success',
				message:
					action === 'approve'
						? `Approved join request for ${targetName}.`
						: `Declined join request for ${targetName}.`,
			});
		} catch (error) {
			const message =
				error instanceof Error
					? error.message
					: `Failed to ${action} request.`;
			setSheetFeedback({ type: 'error', message });
		} finally {
			setBusyId(null);
		}
	};
	const runReports = async (
		reports: CommunityReportItem[],
		action: CommunityReportAction,
		busyKey: string
	): Promise<void> => {
		setBusyId(busyKey);
		try {
			await onModerateReports(reports, action);
			const subject = reports.length === 1 ? 'Report' : `${reports.length} reports`;
			const actionLabel =
				action === 'hide'
					? `Content hidden and ${subject.toLowerCase()} resolved.`
					: action === 'resolve'
						? `${subject} resolved.`
						: action === 'dismiss'
							? `${subject} dismissed.`
							: `${subject} assigned to you.`;
			setSheetFeedback({ type: 'success', message: actionLabel });
		} catch (error) {
			const message =
				error instanceof Error
					? error.message
					: 'Failed to moderate report.';
			setSheetFeedback({ type: 'error', message });
		} finally {
			setBusyId(null);
		}
	};
	const showMoreActivity = async (): Promise<void> => {
		if (activityRows < activities.length) {
			setActivityRows((rows) => rows + ROWS_PER_PAGE);
			return;
		}
		setIsLoadingOlder(true);
		try {
			await onLoadOlderPosts();
			setActivityRows((rows) => rows + ROWS_PER_PAGE);
		} catch (error) {
			console.error('[CommunityDashboardSheet.showMoreActivity] Error:', error instanceof Error ? error.message : error);
			setSheetFeedback({ type: 'error', message: error instanceof Error ? error.message : 'Older activity could not be loaded.' });
		} finally {
			setIsLoadingOlder(false);
		}
	};
	const openContent = (type: CommunityReportTarget, id: string): void => {
		onClose();
		if (type === 'event') router.push({ pathname: '/events/[id]', params: { id } });
		else if (type === 'post') router.push({ pathname: '/post/[id]', params: { id } });
		else onOpenPolls();
	};
	const runReportPost = async (): Promise<void> => {
		if (!postToReport) return;
		setBusyId(`report-post:${postToReport.id}`);
		try {
			const alreadyReported = await onReportPost(postToReport.id);
			setSheetFeedback({
				type: 'success',
				message: alreadyReported ? 'You have already reported this post.' : 'Post reported for review.',
			});
			if (!alreadyReported) onLoadDashboard(true);
		} catch (error) {
			setSheetFeedback({
				type: 'error',
				message: error instanceof Error ? error.message : 'Failed to report post.',
			});
		} finally {
			setBusyId(null);
			setPostToReport(null);
		}
	};
	const renderShowMore = (label: string, onPress: () => void, isBusy = false) => (
		<TouchableOpacity
			onPress={onPress}
			disabled={isBusy}
			accessibilityRole="button"
			accessibilityState={{ busy: isBusy, disabled: isBusy }}
			style={{ minHeight: 44, marginTop: 12, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.control }}
		>
			{isBusy ? <ActivityIndicator size="small" color={colors.accent} /> : <Text style={{ color: colors.secondaryText, fontWeight: '800' }}>{label}</Text>}
		</TouchableOpacity>
	);
	const SearchField = () => (
		<View
			style={{
				flexDirection: 'row',
				alignItems: 'center',
				paddingHorizontal: 11,
				borderRadius: 13,
				backgroundColor: colors.input,
				borderWidth: 1,
				borderColor: colors.border,
			}}
		>
			<Search size={16} color={colors.icon} />
			<TextInput
				value={search}
				onChangeText={setSearch}
				placeholder="Search this workspace"
				placeholderTextColor={colors.mutedText}
				style={{
					flex: 1,
					paddingHorizontal: 8,
					paddingVertical: 10,
					color: colors.text,
				}}
			/>
		</View>
	);

	const renderOverview = () => {
		const data = dashboard.data;
		const metrics = [
			{
				label: 'Members',
				value: data?.memberCount ?? community.memberCount,
				icon: Users,
			},
			{
				label: 'Posts',
				value: data?.postCount ?? community.postCount,
				icon: BarChart3,
			},
			{ label: 'Events', value: data?.eventCount ?? 0, icon: Activity },
			{ label: 'Polls', value: data?.pollCount ?? 0, icon: BarChart3 },
			{
				label: 'Requests',
				value: data?.pendingRequestCount ?? 0,
				icon: Shield,
			},
			{ label: 'Open reports', value: data?.openReportCount ?? 0, isMinimum: areReportsTruncated, icon: Flag },
		];
		return (
			<View>
			<View
				style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5 }}
			>
				{metrics.map((metric) => (
					<View key={metric.label} style={{ width: '50%', padding: 5 }}>
						<View
							style={{
								padding: 16,
								borderRadius: 17,
								backgroundColor: colors.surface,
								borderWidth: 1,
								borderColor: colors.border,
							}}
						>
							<metric.icon size={20} color={colors.accent} />
							<Text
								style={{
									marginTop: 10,
									color: colors.text,
									fontSize: 23,
									fontWeight: '900',
								}}
							>
								{metric.value.toLocaleString()}{'isMinimum' in metric && metric.isMinimum ? '+' : ''}
							</Text>
							<Text style={{ color: colors.mutedText, fontSize: 12 }}>
								{metric.label}
							</Text>
						</View>
					</View>
				))}
			</View>
			{onOpenSettings && community.permissions.canEdit ? (
				<TouchableOpacity
					onPress={() => {
						onClose();
						afterModalClose(onOpenSettings);
					}}
					accessibilityRole="button"
					style={{
						flexDirection: 'row',
						alignItems: 'center',
						justifyContent: 'center',
						minHeight: 46,
						marginTop: 10,
						borderRadius: 14,
						backgroundColor: colors.control,
						borderWidth: 1,
						borderColor: colors.border,
					}}
				>
					<Settings2 size={17} color={colors.text} />
					<Text style={{ marginLeft: 7, color: colors.text, fontWeight: '900' }}>
						Community settings
					</Text>
				</TouchableOpacity>
			) : null}
			</View>
		);
	};

	const renderWorkspaceError = (message: string, onRetry: () => void) => (
		<View
			style={{
				alignItems: 'center',
				marginTop: 24,
				padding: 20,
				borderRadius: 16,
				backgroundColor: colors.destructiveSurface,
				borderWidth: 1,
				borderColor: colors.destructive,
			}}
		>
			<Text
				style={{
					color: colors.destructiveText,
					textAlign: 'center',
					lineHeight: 20,
				}}
			>
				{message}
			</Text>
			<TouchableOpacity
				onPress={onRetry}
				style={{
					marginTop: 12,
					minHeight: 40,
					paddingHorizontal: 18,
					alignItems: 'center',
					justifyContent: 'center',
					borderRadius: 12,
					backgroundColor: colors.accent,
				}}
			>
				<Text style={{ color: colors.onAccent, fontWeight: '900' }}>Retry</Text>
			</TouchableOpacity>
		</View>
	);

	const dashboardTab =
		tab === 'overview' || tab === 'activity' || tab === 'reports';
	const dashboardFailed =
		dashboardTab && dashboard.status === 'error' && !dashboard.data;
	const currentRefreshing =
		tab === 'members'
			? members.status === 'refreshing'
			: tab === 'requests'
				? requests.status === 'refreshing'
				: dashboard.status === 'refreshing';
	const refreshCurrentTab = (): void => {
		if (tab === 'members') onLoadMembers(true);
		else if (tab === 'requests') onLoadRequests(true);
		else onLoadDashboard(true);
	};

	return (
		<Modal
			visible={visible}
			transparent
			statusBarTranslucent
			navigationBarTranslucent
			animationType="none"
			presentationStyle="overFullScreen"
			onRequestClose={onClose}
		>
			<SwipeDismissSurface
				visible={visible}
				onDismiss={onClose}
				handleColor={colors.border}
				accessibilityLabel="Swipe down to close community dashboard"
				style={{ flex: 1, backgroundColor: colors.canvas }}
			>
				<SafeAreaView /* discipline-exempt safe-area-edges: the swipe surface applies the top inset */
					edges={['left', 'right']}
					style={{ flex: 1, backgroundColor: colors.canvas }}
				>
					<View
						style={{
							flexDirection: 'row',
							alignItems: 'center',
							minHeight: 64,
							paddingHorizontal: 16,
							backgroundColor: colors.surface,
							borderBottomWidth: 1,
							borderBottomColor: colors.border,
						}}
					>
						<View style={{ flex: 1 }}>
							<Text
								style={{ color: colors.text, fontSize: 20, fontWeight: '900' }}
							>
								Community dashboard
							</Text>
							<Text
								style={{ marginTop: 2, color: colors.mutedText, fontSize: 12 }}
							>
								{community.title} · {community.viewerRole}
							</Text>
						</View>
						<TouchableOpacity
							onPress={onClose}
							accessibilityLabel="Close community dashboard"
							accessibilityRole="button"
							hitSlop={12}
							style={{
								width: 44,
								height: 44,
								borderRadius: 22,
								alignItems: 'center',
								justifyContent: 'center',
								backgroundColor: colors.control,
							}}
						>
							<X size={23} color={colors.icon} />
						</TouchableOpacity>
					</View>
					{sheetFeedback ? (
						<View
							style={{
								flexDirection: 'row',
								alignItems: 'center',
								paddingHorizontal: 16,
								paddingVertical: 10,
								backgroundColor:
									sheetFeedback.type === 'success'
										? colors.successSurface
										: colors.destructiveSurface,
								borderBottomWidth: 1,
								borderBottomColor:
									sheetFeedback.type === 'success'
										? colors.accent
										: colors.destructive,
							}}
						>
							{sheetFeedback.type === 'success' ? (
								<CheckCircle2 size={16} color={colors.successText} />
							) : (
								<AlertCircle size={16} color={colors.destructiveText} />
							)}
							<Text
								style={{
									flex: 1,
									marginLeft: 8,
									fontSize: 13,
									fontWeight: '700',
									color:
										sheetFeedback.type === 'success'
											? colors.successText
											: colors.destructiveText,
								}}
							>
								{sheetFeedback.message}
							</Text>
							<TouchableOpacity
								onPress={() => setSheetFeedback(null)}
								hitSlop={8}
								accessibilityLabel="Dismiss message"
								accessibilityRole="button"
								style={{ marginLeft: 8, padding: 2 }}
							>
								<X
									size={16}
									color={
										sheetFeedback.type === 'success'
											? colors.successText
											: colors.destructiveText
									}
								/>
							</TouchableOpacity>
						</View>
					) : null}
					<ScrollView
						horizontal
						showsHorizontalScrollIndicator={false}
						keyboardShouldPersistTaps="handled"
						contentContainerStyle={{
							paddingHorizontal: 10,
							paddingVertical: 9,
						}}
						style={{
							flexGrow: 0,
							backgroundColor: colors.surface,
							borderBottomWidth: 1,
							borderBottomColor: colors.border,
						}}
					>
						{TABS.map((option) => (
							<TouchableOpacity
								key={option.value}
								onPress={() => {
									setTab(option.value);
									setSearch('');
								}}
								accessibilityRole="tab"
								accessibilityState={{ selected: tab === option.value }}
								style={{
									marginRight: 6,
									minHeight: 42,
									justifyContent: 'center',
									paddingHorizontal: 13,
									borderRadius: 11,
									backgroundColor:
										tab === option.value
											? colors.selectedControl
											: colors.control,
								}}
							>
								<Text
									style={{
										color:
											tab === option.value
												? colors.selectedText
												: colors.mutedText,
										fontWeight: '800',
										fontSize: 11,
									}}
								>
									{option.label}
								</Text>
							</TouchableOpacity>
						))}
					</ScrollView>
					<ScrollView
						keyboardShouldPersistTaps="handled"
						contentContainerStyle={{ padding: 16, paddingBottom: 45 }}
					>
						<View
							style={{
								flexDirection: 'row',
								alignItems: 'center',
								marginBottom: 12,
							}}
						>
							<Text
								style={{
									flex: 1,
									color: colors.text,
									fontSize: 17,
									fontWeight: '900',
								}}
							>
								{TABS.find((option) => option.value === tab)?.label}
							</Text>
							<TouchableOpacity
								onPress={refreshCurrentTab}
								disabled={currentRefreshing}
								accessibilityRole="button"
								accessibilityLabel={`Refresh ${tab}`}
								style={{
									minHeight: 40,
									paddingHorizontal: 12,
									borderRadius: 12,
									flexDirection: 'row',
									alignItems: 'center',
									justifyContent: 'center',
									backgroundColor: colors.control,
								}}
							>
								{currentRefreshing ? (
									<ActivityIndicator size="small" color={colors.accent} />
								) : (
									<RefreshCw size={16} color={colors.icon} />
								)}
								<Text
									style={{
										marginLeft: 6,
										color: colors.secondaryText,
										fontWeight: '800',
									}}
								>
									Refresh
								</Text>
							</TouchableOpacity>
						</View>
						{dashboard.status === 'hydrating' &&
						!dashboard.data &&
						dashboardTab ? (
							<ActivityIndicator
								color={colors.accent}
								style={{ marginTop: 35 }}
							/>
						) : null}
						{dashboardFailed
							? renderWorkspaceError(
									dashboard.error?.message ??
										'Dashboard data could not be loaded.',
									onLoadDashboard
								)
							: null}
						{tab === 'overview' && !dashboardFailed ? renderOverview() : null}
						{tab === 'members' ? (
							<>
								<SearchField />
								{!members.data ? (
									members.status === 'error' ? (
										renderWorkspaceError(
											members.error?.message ?? 'Members could not be loaded.',
											onLoadMembers
										)
									) : (
										<ActivityIndicator
											color={colors.accent}
											style={{ marginTop: 28 }}
										/>
									)
								) : (
									visibleMembers.map((member) => (
										<TouchableOpacity
											key={member.membershipId || member.userId}
											onPress={() => onManageMember(member)}
											style={{
												flexDirection: 'row',
												alignItems: 'center',
												marginTop: 9,
												padding: 11,
												borderRadius: 14,
												backgroundColor: colors.surface,
												borderWidth: 1,
												borderColor: colors.border,
											}}
										>
											<UserAvatar userId={member.userId} profileImage={member.profilePicture} firstName={member.firstName || member.userName} size={40} />
											<View style={{ flex: 1, marginLeft: 9 }}>
												<Text style={{ color: colors.text, fontWeight: '800' }}>
													{`${member.firstName} ${member.lastName}`.trim() ||
														member.userName}
												</Text>
												<Text
													style={{
														color: colors.mutedText,
														fontSize: 11,
														textTransform: 'capitalize',
													}}
												>
													{member.role}
												</Text>
											</View>
											<Shield size={17} color={colors.icon} />
										</TouchableOpacity>
									))
								)}
							</>
						) : null}
						{tab === 'requests' ? (
							<>
								{!requests.data ? (
									requests.status === 'error' ? (
										renderWorkspaceError(
											requests.error?.message ??
												'Join requests could not be loaded.',
											onLoadRequests
										)
									) : (
										<ActivityIndicator
											color={colors.accent}
											style={{ marginTop: 28 }}
										/>
									)
								) : requests.data.items.length ? (
									requests.data.items.map((request) => (
										<View
											key={request.requestId}
											style={{
												marginBottom: 9,
												padding: 13,
												borderRadius: 15,
												backgroundColor: colors.surface,
												borderWidth: 1,
												borderColor: colors.border,
											}}
										>
											<Text style={{ color: colors.text, fontWeight: '900' }}>
												{`${request.firstName} ${request.lastName}`.trim() ||
													request.userName}
											</Text>
											<Text
												style={{
													marginTop: 3,
													color: colors.mutedText,
													fontSize: 12,
												}}
											>
												@{request.userName}
											</Text>
											<View
												style={{ flexDirection: 'row', gap: 8, marginTop: 11 }}
											>
												{(() => {
													const isRequestBusy =
														busyId?.startsWith(request.requestId) ?? false;
													const isDeclineBusy =
														busyId === `${request.requestId}:decline`;
													const isApproveBusy =
														busyId === `${request.requestId}:approve`;
													return (
														<>
															<TouchableOpacity
																disabled={isRequestBusy}
																onPress={() =>
																	void runRequest(request, 'decline')
																}
																style={{
																	flex: 1,
																	minHeight: 39,
																	alignItems: 'center',
																	justifyContent: 'center',
																	borderRadius: 11,
																	borderWidth: 1,
																	borderColor: colors.destructive,
																	opacity:
																		isRequestBusy && !isDeclineBusy ? 0.6 : 1,
																}}
															>
																{isDeclineBusy ? (
																	<ActivityIndicator
																		size="small"
																		color={colors.destructive}
																	/>
																) : (
																	<Text
																		style={{
																			color: colors.destructiveText,
																			fontWeight: '900',
																		}}
																	>
																		Decline
																	</Text>
																)}
															</TouchableOpacity>
															<TouchableOpacity
																disabled={isRequestBusy}
																onPress={() =>
																	void runRequest(request, 'approve')
																}
																style={{
																	flex: 1,
																	minHeight: 39,
																	alignItems: 'center',
																	justifyContent: 'center',
																	borderRadius: 11,
																	backgroundColor: colors.accent,
																	opacity:
																		isRequestBusy && !isApproveBusy ? 0.6 : 1,
																}}
															>
																{isApproveBusy ? (
																	<ActivityIndicator
																		size="small"
																		color={colors.onAccent}
																	/>
																) : (
																	<Text
																		style={{
																			color: colors.onAccent,
																			fontWeight: '900',
																		}}
																	>
																		Approve
																	</Text>
																)}
															</TouchableOpacity>
														</>
													);
												})()}
											</View>
										</View>
									))
								) : (
									<Text
										style={{
											marginTop: 30,
											color: colors.mutedText,
											textAlign: 'center',
										}}
									>
										No pending requests.
									</Text>
								)}
							</>
						) : null}
						{tab === 'activity' && !dashboardFailed ? (
							<>
								<SearchField />
								<View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
									{ACTIVITY_FILTERS.map((filter) => {
										const selected = activityFilter === filter.value;
										return (
											<TouchableOpacity
												key={filter.value}
												onPress={() => setActivityFilter(filter.value)}
												accessibilityRole="radio"
												accessibilityState={{ selected }}
												style={{
													minHeight: 36,
													justifyContent: 'center',
													paddingHorizontal: 13,
													borderRadius: 999,
													backgroundColor: selected ? colors.selectedControl : colors.control,
												}}
											>
												<Text style={{ color: selected ? colors.selectedText : colors.secondaryText, fontSize: 12, fontWeight: '900' }}>
													{filter.label}
												</Text>
											</TouchableOpacity>
										);
									})}
								</View>
								{activities.length ? (
									activities.slice(0, activityRows).map((item) => (
										<View
											key={`${item.type}-${item.id}`}
											style={{
												flexDirection: 'row',
												alignItems: 'center',
												marginTop: 9,
												borderRadius: 14,
												backgroundColor: colors.surface,
												borderWidth: 1,
												borderColor: colors.border,
											}}
										>
											<TouchableOpacity
												onPress={() => openContent(item.type, item.id)}
												accessibilityRole="button"
												accessibilityLabel={`Open ${item.type} ${item.title}`}
												style={{ flex: 1, flexDirection: 'row', alignItems: 'center', padding: 13 }}
											>
												<View style={{ flex: 1 }}>
													<Text numberOfLines={3} style={{ color: colors.text, fontWeight: '900' }}>
														{item.title}
													</Text>
													<Text
														style={{
															marginTop: 4,
															color: colors.mutedText,
															fontSize: 11,
															textTransform: 'capitalize',
														}}
													>
														{item.type} · {item.creatorName} ·{' '}
														{new Date(item.createdAt).toLocaleString()}
													</Text>
												</View>
												<ChevronRight size={18} color={colors.icon} />
											</TouchableOpacity>
											{item.type === 'post' ? (
												<TouchableOpacity
													onPress={() => setPostToReport(item)}
													accessibilityRole="button"
													accessibilityLabel={`Report post ${item.title}`}
													style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
												>
													<Flag size={17} color={colors.icon} />
												</TouchableOpacity>
											) : null}
										</View>
									))
								) : (
									<Text
										style={{
											marginTop: 30,
											color: colors.mutedText,
											textAlign: 'center',
										}}
									>
										{hasMorePosts ? 'Nothing in the activity loaded so far matches this view.' : 'No activity matches this view.'}
									</Text>
								)}
								{activityRows < activities.length || hasMorePosts ? renderShowMore('Show older activity', () => void showMoreActivity(), isLoadingOlder) : null}
							</>
						) : null}
						{tab === 'reports' && !dashboardFailed ? (
							<>
								<SearchField />
								<ScrollView
									horizontal
									showsHorizontalScrollIndicator={false}
									contentContainerStyle={{ paddingVertical: 10 }}
								>
									{(
										[
											'all',
											'pending',
											'in_review',
											'resolved',
											'dismissed',
										] as const
									).map((status) => (
										<TouchableOpacity
											key={status}
											onPress={() => setStatusFilter(status)}
											style={{
												marginRight: 6,
												paddingHorizontal: 11,
												paddingVertical: 7,
												borderRadius: 999,
												backgroundColor:
													statusFilter === status
														? colors.selectedControl
														: colors.control,
											}}
										>
											<Text
												style={{
													color:
														statusFilter === status
															? colors.selectedText
															: colors.secondaryText,
													fontSize: 10,
													fontWeight: '900',
													textTransform: 'capitalize',
												}}
											>
												{status.replace('_', ' ')}
											</Text>
										</TouchableOpacity>
									))}
								</ScrollView>
								{areReportsTruncated ? (
									<Text style={{ marginBottom: 10, color: colors.mutedText, fontSize: 12, lineHeight: 17 }}>
										This Community has more reports than the app can show. Some may be missing here and in the counts.
									</Text>
								) : null}
								{reportGroups.length ? (
									reportGroups.slice(0, reportRows).map((group) => (
										<CommunityReportGroupCard
											key={group.key}
											group={group}
											mayHaveMore={areReportsTruncated}
											busyId={busyId ?? ''}
											onView={(reported) => openContent(reported.targetType, reported.targetId)}
											onAction={(reports, action, busyKey) => void runReports(reports, action, busyKey)}
										/>
									))
								) : (
									<Text
										style={{
											marginTop: 25,
											color: colors.mutedText,
											textAlign: 'center',
										}}
									>
										No reports match this view.
									</Text>
								)}
								{reportRows < reportGroups.length ? renderShowMore('Show more reports', () => setReportRows((rows) => rows + ROWS_PER_PAGE)) : null}
							</>
						) : null}
					</ScrollView>
				</SafeAreaView>
			</SwipeDismissSurface>
			<CustomModal
				visible={postToReport !== null}
				type="warning"
				title="Report this post?"
				message="It is added to this Community's reports for the team to review."
				confirmText="Report post"
				cancelText="Cancel"
				isLoading={busyId?.startsWith('report-post:') ?? false}
				onConfirm={() => void runReportPost()}
				onCancel={() => setPostToReport(null)}
				onClose={() => setPostToReport(null)}
			/>
			{memberActions}
		</Modal>
	);
}
