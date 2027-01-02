import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner-native';
import {
	RefreshControl,
	ScrollView,
	Text,
	TouchableOpacity,
	View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
	Ban,
	ChevronLeft,
	Flag,
	Lock,
	SearchX,
	MessageCircle,
	Plus,
	Share2,
} from 'lucide-react-native';
import SaveButton from '@/components/ui/SaveButton';
import { AuthService, type UserProfile } from '@/lib/services/AuthService';
import { CommunityService } from '@/lib/services/CommunityService';
import { CommunityDetailResourceService } from '@/lib/services/CommunityDetailResourceService';
import {
	CommunityDashboardService,
	type CommunityReportAction,
} from '@/lib/services/CommunityDashboardService';
import { CommunitiesResourceService } from '@/lib/services/CommunitiesResourceService';
import { EventService } from '@/lib/services/EventService';
import { ModerationService } from '@/lib/services/ModerationService';
import { FeedResourceService } from '@/lib/services/FeedResourceService';
import { deepLinkService } from '@/lib/services/DeepLinkService';
import { useCommunityDetailResource } from '@/lib/hooks/useCommunityDetailResource';
import { useCommunityFeedResource } from '@/lib/hooks/useCommunityFeedResource';
import { useResourceStore } from '@/lib/store/useResourceStore';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import type {
	CommunityCardModel,
	CommunityDashboardData,
	CommunityJoinRequest,
	CommunityMember,
	CommunityMutationResult,
	CommunityPoll,
	CommunityReportItem,
	CommunityTab,
	UpdateCommunityInput,
} from '@/lib/types/community';
import type { ResourceState } from '@/lib/types/resourceState';
import type { PostItem } from '@/lib/services/PostService';
import CreateEventModal from '@/components/events/createEventModal/CreateEventModal';
import type { Event } from '@/types/eventTypes';
import PostCardSection from '@/components/home/MiddleSection/MiddleSectionComponent/PostCardSection/PostCardSection';
import { useOnScreenVideoPost } from '@/lib/hooks/useOnScreenVideoPost';
import CommentsModal from '@/components/home/MiddleSection/MiddleSectionComponent/CommentsModal/CommentsModal';
import CreatePostModal from '@/components/home/MiddleSection/MiddleSectionComponent/CreatePostModal';
import PostUploadProgressBanner from '@/components/home/PostUploadProgressBanner';
import CommunityDetailHeader from '@/components/communities/detail/CommunityDetailHeader';
import CommunityAboutWorkspace from '@/components/communities/detail/CommunityAboutWorkspace';
import CommunityMembersWorkspace from '@/components/communities/detail/CommunityMembersWorkspace';
import CommunityEventsWorkspace from '@/components/communities/detail/CommunityEventsWorkspace';
import CommunityPollsWorkspace from '@/components/communities/detail/CommunityPollsWorkspace';
import CommunityProjectsWorkspace from '@/components/communities/detail/CommunityProjectsWorkspace';
import CommunityContributionRequests from '@/components/communities/detail/CommunityContributionRequests';
import CommunityLearningWorkspace from '@/components/communities/detail/CommunityLearningWorkspace';
import CommunityProjectProposals from '@/components/communities/detail/CommunityProjectProposals';
import { CommunityTaskConversionSheet } from '@/components/communities/detail/CommunityTaskConversionSheet';
import { CommunitySourceRequests } from '@/components/communities/detail/CommunitySourceRequests';
import { CommunityProjectApprovals } from '@/components/communities/detail/CommunityProjectApprovals';
import CommunityDashboardSheet from '@/components/communities/detail/CommunityDashboardSheet';
import EditCommunityModal from '@/components/communities/detail/EditCommunityModal';
import KeyboardSafeView from '@/components/ui/KeyboardSafeView';
import { useCommunityWorkspaceOverview } from '@/lib/hooks/useCommunityWorkspace';
import { COMMUNITY_MODULE_IDS, COMMUNITY_MODULE_LABELS, communityModuleViewAction, type CommunityModuleId } from '@/lib/communityPermissions';
import type { CommunityCalendarEntry, CommunitySearchKind, CommunitySearchResult } from '@/lib/types/communityWorkspace';
import CommunityNoticeboardWorkspace from '@/components/communities/workspace/CommunityNoticeboardWorkspace';
import CommunityDiscussionsWorkspace from '@/components/communities/workspace/CommunityDiscussionsWorkspace';
import CommunityChatsWorkspace from '@/components/communities/workspace/CommunityChatsWorkspace';
import CommunityCalendarWorkspace from '@/components/communities/workspace/CommunityCalendarWorkspace';
import CommunityFormsWorkspace from '@/components/communities/workspace/CommunityFormsWorkspace';
import CommunityResourcesWorkspace from '@/components/communities/workspace/CommunityResourcesWorkspace';
import CommunityCommitteesWorkspace from '@/components/communities/workspace/CommunityCommitteesWorkspace';
import CommunityDirectoryWorkspace from '@/components/communities/workspace/CommunityDirectoryWorkspace';
import CommunitySearchWorkspace from '@/components/communities/workspace/CommunitySearchWorkspace';
import CommunityOwnerCard from '@/components/communities/workspace/CommunityOwnerCard';
import CommunityWorkspaceSettings from '@/components/communities/workspace/CommunityWorkspaceSettings';
import CommunityPostReactions, { useCommunityReactions } from '@/components/communities/workspace/CommunityPostReactions';
import CommunityMemberActionSheet from '@/components/communities/detail/CommunityMemberActionSheet';
import CommunityDetailSkeleton from '@/components/communities/detail/CommunityDetailSkeleton';
import { SkeletonPostCard } from '@/components/home/SkeletonLoaders';
import CommunityReportModal from '@/components/communities/CommunityReportModal';
import CustomModal from '@/components/ui/CustomModal';
import IdentityVerificationModal from '@/components/jobs/IdentityVerificationModal';
import ShareContentSheet from '@/components/sharing/ShareContentSheet';
import CopyrightFooter from '@/components/ui/CopyrightFooter';
import {
	postAuthorizationService,
	POST_VERIFICATION_REQUIRED_MESSAGE,
} from '@/lib/services/PostAuthorizationService';
import type { ReportReasonCategory } from '@/lib/services/ModerationService';
import { CHILD_SAFETY_REASON_CATEGORY } from '@/lib/services/ModerationService';
import type { ChildSafetyIntakeValues } from '@/lib/types/childSafety';

type ConfirmationAction = 'leave' | 'delete' | 'poll-delete' | null;
type ReportTarget =
	| { kind: 'community' }
	| { kind: 'poll'; poll: CommunityPoll }
	| { kind: 'event'; event: Event };
type ConfirmationState = {
	visible: boolean;
	action: ConfirmationAction;
	title: string;
	message: string;
	poll: CommunityPoll | null;
};

const authService = AuthService.getInstance();
const communityService = CommunityService.getInstance();
const detailService = CommunityDetailResourceService.getInstance();
const dashboardService = CommunityDashboardService.getInstance();
const directoryService = CommunitiesResourceService.getInstance();
const eventService = EventService.getInstance();
const moderationService = ModerationService.getInstance();
const feedService = FeedResourceService.getInstance();

const INITIAL_CONFIRMATION: ConfirmationState = {
	visible: false,
	action: null,
	title: '',
	message: '',
	poll: null,
};
const EMPTY_DASHBOARD: ResourceState<CommunityDashboardData> = {
	data: null,
	status: 'idle',
	source: 'memory',
	updatedAt: null,
	isStale: true,
	error: null,
};

const TAB_OF_MODULE: { [moduleId in CommunityModuleId]: CommunityTab } = {
	feed: 'posts', chats: 'chats', noticeboard: 'noticeboard', discussions: 'discussions', events: 'events', calendar: 'calendar', polls: 'polls',
	resources: 'resources', forms: 'forms', committees: 'committees', members: 'members', projects: 'projects', learning: 'learning',
};
const TAB_TARGETS: CommunityTab[] = ['chats', 'projects', 'learning', 'noticeboard', 'discussions', 'calendar', 'resources', 'forms', 'committees', 'events', 'polls', 'members', 'about', 'search'];

export default function CommunityDetailScreen() {
	const router = useRouter();
	const params = useLocalSearchParams<{ id: string; dashboard?: string; tab?: string }>();
	const identifier = Array.isArray(params.id)
		? (params.id[0] ?? '')
		: (params.id ?? '');
	const { colors } = useAppTheme();
	const viewerId = authService.getCurrentUser()?.uid ?? '';
	const resources = useCommunityDetailResource(viewerId, identifier);
	const {
		detail,
		members,
		requests,
		events,
		polls,
		refreshDetail,
		loadMembers,
		loadMoreMembers,
		searchMembers,
		loadRequests,
		loadEvents,
		loadPolls,
	} = resources;
	const detailData = detail.data;
	const community = detailData?.community ?? null;
	const communityId = community?.id ?? '';
	const { resource: postResource, refresh: refreshPosts } =
		useCommunityFeedResource(
			viewerId,
			communityId,
			Boolean(community?.permissions.canView)
		);
	const posts = useMemo(() => postResource.data ?? [], [postResource.data]);
	const { playingPostId, loadedPostIds, getMediaRef } = useOnScreenVideoPost(posts);
	const categoriesData = useResourceStore(
		(state) => state.communityCategories.data
	);
	const categories = useMemo(() => categoriesData ?? [], [categoriesData]);
	const dashboard =
		useResourceStore((state) =>
			communityId ? state.communityDashboards[communityId] : undefined
		) ?? EMPTY_DASHBOARD;
	const [profile, setProfile] = useState<UserProfile | null>(null);
	const [activeTab, setActiveTab] = useState<CommunityTab>('posts');
	const { overview: workspace, setOverview: setWorkspace } = useCommunityWorkspaceOverview(
		communityId,
		Boolean(viewerId && community?.permissions.canView)
	);
	const workspaceLabel = (moduleId: CommunityModuleId): string =>
		workspace?.moduleLabels[moduleId]?.trim() || COMMUNITY_MODULE_LABELS[moduleId];
	const communityVisibility = workspace?.visibility ?? (community?.isHidden ? 'hidden' : community?.isPrivate ? 'private' : 'public');
	const communityAudience = communityVisibility === 'public' ? undefined : communityVisibility;
	const reactions = useCommunityReactions(
		communityId,
		posts.map((post) => post.id),
		Boolean(workspace && activeTab === 'posts')
	);
	const [proposalSource, setProposalSource] = useState<{ postId: string; communityId: string; authorId: string } | null>(null);
	// authorId is the signed-in member starting the task; postAuthorId wrote the discussion (consent needed when different).
	const [taskSource, setTaskSource] = useState<{ postId: string; communityId: string; authorId: string; postAuthorId: string } | null>(null);
	const activeTaskSource = taskSource?.communityId === communityId && taskSource?.authorId === viewerId ? taskSource : null;
	const initialSourcePostId = proposalSource?.communityId === communityId && proposalSource?.authorId === viewerId
		? proposalSource?.postId : undefined;
	const [activePostId, setActivePostId] = useState<string | null>(null);
	const [createPostVisible, setCreatePostVisible] = useState(false);
	const [isVerificationModalOpen, setIsVerificationModalOpen] = useState(false);
	const [dashboardVisible, setDashboardVisible] = useState(false);
	const [editVisible, setEditVisible] = useState(false);
	const [busy, setBusy] = useState(false);
	const [feedback, setFeedback] = useState<string | null>(null);
	const [managedMember, setManagedMember] = useState<CommunityMember | null>(
		null
	);
	const [confirmation, setConfirmation] =
		useState<ConfirmationState>(INITIAL_CONFIRMATION);
	const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
	const [shareVisible, setShareVisible] = useState(false);
	const [sharedEvent, setSharedEvent] = useState<Event | null>(null);
	const [eventCreateRequestKey, setEventCreateRequestKey] = useState(0);
	const [pollCreateRequestKey, setPollCreateRequestKey] = useState(0);
	const [projectsRefreshKey, setProjectsRefreshKey] = useState(0);
	const handledDashboardTargetRef = useRef('');
	const dashboardTarget =
		params.dashboard === 'requests' || params.dashboard === 'reports'
			? params.dashboard
			: undefined;

	useEffect(() => {
		if (!viewerId) return;
		void authService
			.getUserProfile(viewerId)
			.then(setProfile)
			.catch(() => setProfile(null));
	}, [viewerId]);

	useEffect(() => {
		if (
			!communityId ||
			!dashboardTarget ||
			handledDashboardTargetRef.current === `${communityId}:${dashboardTarget}`
		)
			return;
		handledDashboardTargetRef.current = `${communityId}:${dashboardTarget}`;
		setDashboardVisible(true);
	}, [communityId, dashboardTarget]);

	// tab=… (a notification or a shared link, e.g. tab=noticeboard) opens that tab once per Community.
	const handledTabTargetRef = useRef('');
	const tabTarget = TAB_TARGETS.find((tab) => tab === params.tab);
	useEffect(() => {
		if (!communityId || !tabTarget || handledTabTargetRef.current === `${communityId}:${tabTarget}`) return;
		handledTabTargetRef.current = `${communityId}:${tabTarget}`;
		setActiveTab(tabTarget);
	}, [communityId, tabTarget]);

	useEffect(() => {
		if (!communityId || !community?.permissions.canView) return;
		if (activeTab === 'members' || activeTab === 'committees') void loadMembers();
		if (activeTab === 'events') void loadEvents();
		if (activeTab === 'polls') void loadPolls();
	}, [
		activeTab,
		community?.permissions.canView,
		communityId,
		loadEvents,
		loadMembers,
		loadPolls,
	]);

	const activePost = useMemo(
		() => posts.find((post) => post.id === activePostId) ?? null,
		[activePostId, posts]
	);

	const reconcileCommunity = useCallback(async (): Promise<void> => {
		if (!viewerId || !identifier) return;
		await refreshDetail();
		const latest =
			useResourceStore.getState().communityDetails[identifier]?.data?.community;
		if (latest) await directoryService.patchCommunity(viewerId, latest);
	}, [identifier, refreshDetail, viewerId]);

	const handleMembershipAction = async (): Promise<void> => {
		if (!community || busy) return;
		setBusy(true);
		try {
			let result: CommunityMutationResult;
			if (community.membershipState === 'pending') {
				result = await communityService.cancelRequest(community.id, community.memberCount);
				toast.success('Your membership request was canceled.');
			} else {
				result = await communityService.joinOrRequestAccess(community);
				// A toast, not a pop-up: the button already changes to Leave, and a second modal is unreliable on iOS.
				toast.success(
					result.membershipState === 'member'
						? 'You joined the community.'
						: 'Your request was sent to the community team.'
				);
			}
			const updated: CommunityCardModel = {
				...community,
				membershipState: result.membershipState,
				memberCount: result.memberCount,
				permissions: {
					...community.permissions,
					canJoin: result.membershipState === 'none' && !community.isPrivate,
					canRequestAccess:
						result.membershipState === 'none' && community.isPrivate,
					canCancelRequest: result.membershipState === 'pending',
					canLeave: result.membershipState === 'member',
					canView: result.membershipState === 'member' || !community.isPrivate,
				},
			};
			const state = {
				...detail,
				data: detailData ? { ...detailData, community: updated } : null,
				status: 'ready' as const,
				source: 'network' as const,
				updatedAt: Date.now(),
				isStale: false,
				error: null,
			};
			useResourceStore.getState().setCommunityDetail(identifier, state);
			if (community.id && community.id !== identifier)
				useResourceStore.getState().setCommunityDetail(community.id, state);
			if (community.slug && community.slug !== identifier)
				useResourceStore.getState().setCommunityDetail(community.slug, state);
			await directoryService.patchCommunity(viewerId, updated);
			void reconcileCommunity().catch((error: unknown) => {
				console.warn('[CommunityDetail.reconcileCommunity] Error:', error instanceof Error ? error.message : 'refresh failed');
			});
		} catch (error: unknown) {
			setFeedback(
				error instanceof Error
					? error.message
					: 'Community membership could not be updated.'
			);
		} finally {
			setBusy(false);
		}
	};

	const handleLike = async (): Promise<void> => {
		if (!community || busy) return;
		setBusy(true);
		try {
			const reaction = await communityService.toggleCommunityLike(
				community.id,
				!community.isLikedByViewer
			);
			const updated: CommunityCardModel = {
				...community,
				isLikedByViewer: reaction.liked,
				likeCount: reaction.likeCount,
			};
			useResourceStore
				.getState()
				.setCommunityDetail(identifier, {
					...detail,
					data: detailData ? { ...detailData, community: updated } : null,
					status: 'ready',
					source: 'network',
					updatedAt: Date.now(),
					isStale: false,
					error: null,
				});
			await directoryService.patchCommunity(viewerId, updated);
		} catch (error: unknown) {
			setFeedback(
				error instanceof Error
					? error.message
					: 'Community like could not be updated.'
			);
		} finally {
			setBusy(false);
		}
	};

	const handleShare = (): void => {
		if (community) setShareVisible(true);
	};

	const handleRefresh = async (): Promise<void> => {
		await Promise.all([refreshDetail(), refreshPosts()]);
		if (activeTab === 'members') await loadMembers(true);
		if (activeTab === 'events') await loadEvents(true);
		if (activeTab === 'polls') await loadPolls(true);
		if (activeTab === 'projects') setProjectsRefreshKey((key) => key + 1);
	};

	const handlePostUpdate = (post: PostItem): void => {
		void feedService.patchPost(post);
	};
	const handlePostDelete = (postId: string): void => {
		void feedService.removePosts((post) => post.id === postId);
	};

	// Hosting and editing open the full event form (the website's community page uses the same CreateEventModal).
	const [eventFormTarget, setEventFormTarget] = useState<{ mode: 'create' } | { mode: 'edit'; event: Event } | null>(null);

	const handleReviewRequest = async (
		request: CommunityJoinRequest,
		action: 'approve' | 'decline'
	): Promise<void> => {
		if (!community) return;
		await communityService.reviewJoinRequest(
			community.id,
			request.requestId,
			request.userId,
			action
		);
		await Promise.all([
			loadRequests(true),
			loadMembers(true),
			reconcileCommunity(),
		]);
	};

	const handleManageMember = (member: CommunityMember): void => {
		setManagedMember(member);
	};

	const refreshMemberResources = async (): Promise<void> => {
		await Promise.all([
			loadMembers(true),
			loadRequests(true),
			reconcileCommunity(),
		]);
	};

	const handleMemberRoleChange = async (
		member: CommunityMember,
		role: 'member' | 'moderator' | 'admin'
	): Promise<void> => {
		if (!community) return;
		try {
			await communityService.updateMemberRole(community.id, member.userId, role);
			await refreshMemberResources();
			const memberName =
				`${member.firstName} ${member.lastName}`.trim() || member.userName;
			setFeedback(`Role updated to ${role} for ${memberName}.`);
		} catch (error) {
			const message =
				error instanceof Error
					? error.message
					: 'Failed to update member role.';
			setFeedback(message);
		}
	};

	const handleRemoveMember = async (member: CommunityMember): Promise<void> => {
		if (!community) return;
		try {
			await communityService.removeMember(community.id, member.userId);
			await refreshMemberResources();
			const memberName =
				`${member.firstName} ${member.lastName}`.trim() || member.userName;
			setFeedback(`${memberName} was removed from the community.`);
		} catch (error) {
			const message =
				error instanceof Error
					? error.message
					: 'Failed to remove member.';
			setFeedback(message);
		}
	};

	const handleBanMember = async (member: CommunityMember): Promise<void> => {
		if (!community) return;
		try {
			await communityService.banMember(community.id, member.userId);
			await refreshMemberResources();
			const memberName =
				`${member.firstName} ${member.lastName}`.trim() || member.userName;
			setFeedback(`${memberName} was banned from the community.`);
		} catch (error) {
			const message =
				error instanceof Error
					? error.message
					: 'Failed to ban member.';
			setFeedback(message);
		}
	};

	const handleUpdateCommunity = async (
		updates: UpdateCommunityInput
	): Promise<void> => {
		if (!community) return;
		try {
			const updated = await communityService.updateCommunity(
				community.id,
				updates
			);
			await directoryService.patchCommunity(viewerId, updated);
			void reconcileCommunity().catch((error: unknown) => {
				console.warn('[CommunityDetail.reconcileCommunity] Error:', error instanceof Error ? error.message : 'refresh failed');
			});
			setFeedback('Community settings updated successfully.');
		} catch (error) {
			const message =
				error instanceof Error
					? error.message
					: 'Failed to update community settings.';
			setFeedback(message);
		}
	};

	const handleLoadDashboard = useCallback(
		(force = false): void => {
			if (!viewerId || !communityId) return;
			void dashboardService
				.hydrate(viewerId, communityId)
				.then(() => dashboardService.refresh(viewerId, communityId, force));
		},
		[communityId, viewerId]
	);

	const handleLoadDashboardMembers = useCallback(
		(force = false): void => {
			void loadMembers(force);
		},
		[loadMembers]
	);

	const handleLoadDashboardRequests = useCallback(
		(force = false): void => {
			void loadRequests(force);
		},
		[loadRequests]
	);

	const handleOpenDashboard = useCallback((): void => {
		setDashboardVisible(true);
		handleLoadDashboard();
		handleLoadDashboardMembers();
		handleLoadDashboardRequests();
	}, [
		handleLoadDashboard,
		handleLoadDashboardMembers,
		handleLoadDashboardRequests,
	]);

	const handleCloseDashboard = useCallback((): void => {
		setDashboardVisible(false);
	}, []);

	const handleModerateReports = async (
		reports: CommunityReportItem[],
		action: CommunityReportAction
	): Promise<void> => {
		const report = reports[0];
		if (!community || !report) return;
		await dashboardService.moderate(viewerId, {
			communityId: community.id,
			reportIds: reports.map((entry) => entry.id),
			action,
			targetId: report.targetId,
			targetType: report.targetType,
			resolutionNote:
				action === 'hide'
					? 'Content hidden by a community moderator.'
					: undefined,
		});
		if (action === 'hide' && report.targetType === 'post') await refreshPosts();
		if (action === 'hide' && report.targetType === 'event')
			await loadEvents(true);
		if (action === 'hide' && report.targetType === 'poll')
			await loadPolls(true);
	};

	const handleConfirm = async (): Promise<void> => {
		if (!community || !confirmation.action || busy) return;
		setBusy(true);
		try {
			if (confirmation.action === 'leave') {
				const result = await communityService.leaveCommunity(community.id, community.memberCount);
				const updated: CommunityCardModel = {
					...community,
					membershipState: 'none',
					memberCount: result.memberCount,
					permissions: {
						...community.permissions,
						canJoin: !community.isPrivate,
						canRequestAccess: community.isPrivate,
						canCancelRequest: false,
						canLeave: false,
						canView: !community.isPrivate,
					},
				};
				const state = {
					...detail,
					data: detailData ? { ...detailData, community: updated } : null,
					status: 'ready' as const,
					source: 'network' as const,
					updatedAt: Date.now(),
					isStale: false,
					error: null,
				};
				useResourceStore.getState().setCommunityDetail(identifier, state);
				if (community.id && community.id !== identifier)
					useResourceStore.getState().setCommunityDetail(community.id, state);
				if (community.slug && community.slug !== identifier)
					useResourceStore.getState().setCommunityDetail(community.slug, state);
				await directoryService.patchCommunity(viewerId, updated);
				void reconcileCommunity().catch((error: unknown) => {
					console.warn('[CommunityDetail.reconcileCommunity] Error:', error instanceof Error ? error.message : 'refresh failed');
				});
				toast.success('You left the community.');
			} else if (confirmation.action === 'delete') {
				await communityService.deleteCommunity(community.id);
				await directoryService.removeCommunity(viewerId, community.id);
				setConfirmation(INITIAL_CONFIRMATION);
				router.back();
				return;
			} else if (confirmation.action === 'poll-delete' && confirmation.poll) {
				await detailService.deletePoll(
					viewerId,
					community.id,
					confirmation.poll.id
				);
			}
			setConfirmation(INITIAL_CONFIRMATION);
		} catch (error: unknown) {
			setFeedback(
				error instanceof Error
					? error.message
					: 'The community action could not be completed.'
			);
		} finally {
			setBusy(false);
		}
	};

	const showConfirmation = (
		action: ConfirmationAction,
		title: string,
		message: string,
		poll: CommunityPoll | null = null
	): void => {
		setConfirmation({ visible: true, action, title, message, poll });
	};

	const handleSubmitReport = async (
		category: ReportReasonCategory,
		reason: string,
		details: string,
		childSafety?: ChildSafetyIntakeValues
	): Promise<void> => {
		if (!community || !reportTarget) return;
		if (category === CHILD_SAFETY_REASON_CATEGORY) {
			const targetId =
				reportTarget.kind === 'community'
					? community.id
					: reportTarget.kind === 'poll'
						? reportTarget.poll.id
						: reportTarget.event.id;
			if (!targetId)
				throw new Error(
					'The selected community content could not be identified.'
				);
			const reference = await moderationService.reportContent(
				reportTarget.kind === 'event'
					? 'event'
					: reportTarget.kind === 'poll'
						? 'other'
						: 'community',
				{
					targetId,
					reasonCategory: category,
					reason,
					description: details,
					routePath: `/communities/${community.slug || community.id}`,
					immediateDanger: childSafety?.immediateDanger,
					goodFaithAcknowledged: childSafety?.goodFaithAcknowledged,
					allowContact: childSafety?.allowContact,
				}
			);
			setFeedback(
				`Restricted report received. Keep confirmation reference ${reference}.`
			);
			setReportTarget(null);
			return;
		}
		if (reportTarget.kind === 'community') {
			await moderationService.reportCommunity({
				targetId: community.id,
				reasonCategory: category,
				reason,
				description: details,
				routePath: `/communities/${community.slug || community.id}`,
			});
			setFeedback('Your report was sent to the Ourlime moderation team.');
		} else {
			const targetId =
				reportTarget.kind === 'poll'
					? reportTarget.poll.id
					: reportTarget.event.id;
			if (!targetId)
				throw new Error(
					'The selected community content could not be identified.'
				);
			await communityService.reportContent({
				communityId: community.id,
				targetId,
				targetType: reportTarget.kind,
				reason,
				details,
			});
			setFeedback(`The ${reportTarget.kind} was reported for review.`);
		}
		setReportTarget(null);
	};

	const handleRequestDelete = (): void => {
		if (!community) return;
		showConfirmation(
			'delete',
			'Delete community?',
			`${community.title} and its community data will be permanently removed.`
		);
	};

	const handleOpenEvent = (event: Event): void => {
		if (!event.id) return;
		router.push({ pathname: '/events/[id]', params: { id: event.id } });
	};

	const handleExploreCommunities = (): void => {
		if (router.canGoBack()) router.back();
		else router.navigate('/communities');
	};

	// Tabs follow the Community's enabled modules, custom labels and the viewer's permissions
	// (lib/communityPermissions.ts, checked on the server by manageCommunityWorkspace). Until that loads, the
	// classic tabs show. Members and About always stay: they hold membership management and Community details.
	const tabs: { value: CommunityTab; label: string }[] = workspace
		? [
			...COMMUNITY_MODULE_IDS
				.filter((moduleId) => moduleId !== 'members' && workspace.modules[moduleId] && workspace.permissions[communityModuleViewAction(moduleId)])
				.map((moduleId) => ({ value: TAB_OF_MODULE[moduleId], label: workspaceLabel(moduleId) })),
			...(workspace.permissions['search.use'] ? [{ value: 'search' as const, label: 'Search' }] : []),
			{ value: 'about', label: 'About' },
			{ value: 'members', label: workspace.modules.members ? workspaceLabel('members') : 'Members' },
		]
		: [
			{ value: 'posts', label: 'Posts' },
			{ value: 'events', label: 'Events' },
			{ value: 'polls', label: 'Polls' },
			{ value: 'projects', label: 'Projects' },
			{ value: 'learning', label: 'Learning' },
			{ value: 'about', label: 'About' },
			{ value: 'members', label: 'Members' },
		];
	const visibleTab: CommunityTab = tabs.some((tab) => tab.value === activeTab) ? activeTab : 'posts';
	const searchKinds: CommunitySearchKind[] = [
		'posts', 'members',
		...(workspace?.modules.events ? ['events' as const] : []),
		...(workspace?.permissions['discussion.view'] ? ['discussions' as const] : []),
		...(workspace?.permissions['resource.view'] ? ['resources' as const] : []),
	];
	const openProfileByUserName = (username: string) => router.push({ pathname: '/profile/[username]', params: { username } });
	const openCalendarEntry = (entry: CommunityCalendarEntry): void => {
		if (entry.kind === 'event') router.push({ pathname: '/events/[id]', params: { id: entry.sourceId } });
		else setActiveTab(entry.kind === 'notice' ? 'noticeboard' : 'forms');
	};
	const openSearchResult = (result: CommunitySearchResult): void => {
		if (result.kind === 'posts') { setActiveTab('posts'); setActivePostId(result.id); return; }
		if (result.kind === 'members') { openProfileByUserName(result.userName || result.snippet.replace(/^@/, '') || result.id); return; }
		if (result.kind === 'events') { router.push({ pathname: '/events/[id]', params: { id: result.id } }); return; }
		setActiveTab(result.kind);
	};

	const initialLoading =
		!detail.data && (detail.status === 'idle' || detail.status === 'hydrating');
	const errorMessage =
		detail.error?.message ?? 'This community could not be loaded.';
	const isNotFound = /not found/i.test(detail.error?.message ?? '');
	const isBanned = community?.membershipState === 'banned';

	// Opened from the members tab, or from the dashboard, which then draws it itself.
	const memberActions = (
		<CommunityMemberActionSheet
			visible={Boolean(managedMember)}
			member={managedMember}
			onClose={() => setManagedMember(null)}
			onRoleChange={handleMemberRoleChange}
			onRemove={handleRemoveMember}
			onBan={handleBanMember}
		/>
	);

	return (
		<SafeAreaView
			edges={['top', 'left', 'right']}
			style={{ flex: 1, backgroundColor: colors.canvas }}
		>
			<View
				style={{
					flexDirection: 'row',
					alignItems: 'center',
					minHeight: 56,
					paddingHorizontal: 12,
					backgroundColor: colors.navigation,
					borderBottomWidth: 1,
					borderBottomColor: colors.navigationBorder,
				}}
			>
				<TouchableOpacity
					onPress={() => {
						if (router.canGoBack()) {
							router.back();
						} else {
							router.navigate('/communities');
						}
					}}
					accessibilityLabel="Back"
					style={{ padding: 8 }}
				>
					<ChevronLeft size={27} color={colors.icon} />
				</TouchableOpacity>
				<Text
					numberOfLines={1}
					style={{
						flex: 1,
						marginHorizontal: 7,
						color: colors.text,
						fontSize: 18,
						fontWeight: '900',
					}}
				>
					{community?.title ?? 'Community'}
				</Text>
				{community ? (
					<>
						<TouchableOpacity
							onPress={handleShare}
							accessibilityLabel="Share community"
							style={{ padding: 8 }}
						>
							<Share2 size={20} color={colors.icon} />
						</TouchableOpacity>
						<SaveButton target={{ type: 'community', itemId: community.id, snapshot: { title: community.title, thumbnail: community.imageUrl ?? null } }} iconSize={20} />
						{community.permissions.canReport ? (
							<TouchableOpacity
								onPress={() => setReportTarget({ kind: 'community' })}
								accessibilityLabel="Report community"
								style={{ padding: 8 }}
							>
								<Flag size={19} color={colors.icon} />
							</TouchableOpacity>
						) : null}
					</>
				) : null}
			</View>

			<PostUploadProgressBanner userId={viewerId} />
			{initialLoading ? (
				<CommunityDetailSkeleton activeTab={activeTab} />
			) : !detailData || !community ? (
				<View
					style={{
						flex: 1,
						alignItems: 'center',
						justifyContent: 'center',
						padding: 28,
					}}
				>
					{isNotFound ? (
						<>
							<SearchX size={44} color={colors.accent} />
							<Text style={{ marginTop: 12, color: colors.text, fontSize: 20, fontWeight: '900', textAlign: 'center' }}>
								Community not found
							</Text>
							<Text style={{ marginTop: 7, color: colors.mutedText, textAlign: 'center', lineHeight: 20 }}>
								The community you are looking for does not exist, has been removed, or the link may be invalid.
							</Text>
						</>
					) : (
						<Text style={{ color: colors.destructiveText, textAlign: 'center' }}>
							{errorMessage}
						</Text>
					)}
					<TouchableOpacity
						onPress={() => (isNotFound ? handleExploreCommunities() : void refreshDetail())}
						style={{
							marginTop: 14,
							paddingHorizontal: 20,
							paddingVertical: 10,
							borderRadius: 999,
							backgroundColor: colors.accent,
						}}
					>
						<Text style={{ color: colors.onAccent, fontWeight: '900' }}>
							{isNotFound ? 'Explore communities' : 'Retry'}
						</Text>
					</TouchableOpacity>
				</View>
			) : (
				// Keeps inline forms (e.g. the events tab's host-an-event form) above the keyboard: the list shrinks.
				<KeyboardSafeView style={{ flex: 1 }}>
				<ScrollView
					refreshControl={
						<RefreshControl
							refreshing={detail.status === 'refreshing'}
							onRefresh={() => void handleRefresh()}
							tintColor={colors.accent}
						/>
					}
					keyboardShouldPersistTaps="handled"
					contentContainerStyle={{ paddingBottom: 48 }}
				>
					<CommunityDetailHeader
						community={community}
						visibility={workspace?.visibility}
						busyAction={busy}
						onMembershipAction={() => void handleMembershipAction()}
						onLeave={() =>
							showConfirmation(
								'leave',
								'Leave community?',
								`You will stop seeing member-only content from ${community.title}.`
							)
						}
						onLike={() => void handleLike()}
						onShare={handleShare}
						onReport={() => setReportTarget({ kind: 'community' })}
						onEdit={() => setEditVisible(true)}
						onDashboard={handleOpenDashboard}
						onDelete={handleRequestDelete}
					/>

					{isBanned ? (
						<View
							style={{
								margin: 16,
								padding: 26,
								alignItems: 'center',
								borderRadius: 19,
								backgroundColor: colors.surface,
								borderWidth: 1,
								borderColor: colors.border,
							}}
						>
							<Ban size={38} color={colors.destructive} />
							<Text style={{ marginTop: 11, color: colors.destructiveText, fontSize: 18, fontWeight: '900' }}>
								Access denied
							</Text>
							<Text style={{ marginTop: 6, color: colors.mutedText, textAlign: 'center' }}>
								You have been banned from this community and cannot access its content.
							</Text>
							<TouchableOpacity
								onPress={handleExploreCommunities}
								style={{ marginTop: 14, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 999, backgroundColor: colors.destructive }}
							>
								<Text style={{ color: '#ffffff', fontWeight: '900' }}>Return to communities</Text>
							</TouchableOpacity>
						</View>
					) : !community.permissions.canView ? (
						<View
							style={{
								margin: 16,
								padding: 26,
								alignItems: 'center',
								borderRadius: 19,
								backgroundColor: colors.surface,
								borderWidth: 1,
								borderColor: colors.border,
							}}
						>
							<Lock size={38} color={colors.icon} />
							<Text
								style={{
									marginTop: 11,
									color: colors.text,
									fontSize: 18,
									fontWeight: '900',
								}}
							>
								Private community
							</Text>
							<Text
								style={{
									marginTop: 6,
									color: colors.mutedText,
									textAlign: 'center',
								}}
							>
								You must request access and be accepted by the community
								admins to view its posts, events, polls and members.
							</Text>
						</View>
					) : (
						<>
							<ScrollView
								horizontal
								showsHorizontalScrollIndicator={false}
								contentContainerStyle={{
									paddingHorizontal: 12,
									paddingVertical: 12,
								}}
								style={{
									borderBottomWidth: 1,
									borderBottomColor: colors.border,
									backgroundColor: colors.surface,
								}}
							>
								{tabs.map((tab) => (
									<TouchableOpacity
										key={tab.value}
										onPress={() => setActiveTab(tab.value)}
										accessibilityRole="tab"
										accessibilityState={{ selected: visibleTab === tab.value }}
										style={{
											marginHorizontal: 4,
											paddingHorizontal: 15,
											paddingVertical: 9,
											borderRadius: 999,
											backgroundColor:
												visibleTab === tab.value
													? colors.selectedControl
													: colors.control,
										}}
									>
										<Text
											style={{
												color:
													visibleTab === tab.value
														? colors.selectedText
														: colors.secondaryText,
												fontWeight: '900',
											}}
										>
											{tab.label}
										</Text>
									</TouchableOpacity>
								))}
							</ScrollView>

							{community.permissions.canPost ||
							community.permissions.canHostEvent ||
							community.permissions.canCreatePoll ||
							community.permissions.canInvite ? (
								<ScrollView
									horizontal
									showsHorizontalScrollIndicator={false}
									contentContainerStyle={{
										paddingHorizontal: 12,
										paddingTop: 13,
									}}
								>
									{community.permissions.canPost ? (
										<TouchableOpacity
											onPress={() => {
												if (!postAuthorizationService.canCreatePost(profile)) {
													setIsVerificationModalOpen(true);
													return;
												}
												setActiveTab('posts');
												setCreatePostVisible(true);
											}}
											style={{
												flexDirection: 'row',
												alignItems: 'center',
												marginHorizontal: 4,
												paddingHorizontal: 13,
												paddingVertical: 10,
												borderRadius: 13,
												backgroundColor: colors.accent,
											}}
										>
											<Plus size={16} color={colors.onAccent} />
											<Text
												style={{
													marginLeft: 5,
													color: colors.onAccent,
													fontWeight: '900',
												}}
											>
												Create Post
											</Text>
										</TouchableOpacity>
									) : null}
									{community.permissions.canHostEvent ? (
										<TouchableOpacity
											onPress={() => {
												setActiveTab('events');
												setEventCreateRequestKey((current) => current + 1);
											}}
											style={{
												marginHorizontal: 4,
												paddingHorizontal: 13,
												paddingVertical: 10,
												borderRadius: 13,
												backgroundColor: colors.control,
											}}
										>
											<Text
												style={{
													color: colors.secondaryText,
													fontWeight: '900',
												}}
											>
												Host Event
											</Text>
										</TouchableOpacity>
									) : null}
									{community.permissions.canCreatePoll ? (
										<TouchableOpacity
											onPress={() => {
												setActiveTab('polls');
												setPollCreateRequestKey((current) => current + 1);
											}}
											style={{
												marginHorizontal: 4,
												paddingHorizontal: 13,
												paddingVertical: 10,
												borderRadius: 13,
												backgroundColor: colors.control,
											}}
										>
											<Text
												style={{
													color: colors.secondaryText,
													fontWeight: '900',
												}}
											>
												Create Poll
											</Text>
										</TouchableOpacity>
									) : null}
									{community.permissions.canInvite ? (
										<TouchableOpacity
											onPress={handleShare}
											style={{
												marginHorizontal: 4,
												paddingHorizontal: 13,
												paddingVertical: 10,
												borderRadius: 13,
												backgroundColor: colors.control,
											}}
										>
											<Text
												style={{
													color: colors.secondaryText,
													fontWeight: '900',
												}}
											>
												Share Invite
											</Text>
										</TouchableOpacity>
									) : null}
								</ScrollView>
							) : null}

							{visibleTab === 'posts' ? (
								<View style={{ paddingTop: 13 }}>
									{postResource.data === null &&
									(postResource.status === 'idle' ||
										postResource.status === 'hydrating') ? (
										<View style={{ paddingHorizontal: 12 }}>
											<SkeletonPostCard />
											<SkeletonPostCard />
										</View>
									) : postResource.data === null && postResource.error ? (
										<View
											style={{
												margin: 16,
												padding: 25,
												alignItems: 'center',
												borderRadius: 18,
												backgroundColor: colors.surface,
											}}
										>
											<Text
												style={{
													color: colors.destructiveText,
													textAlign: 'center',
												}}
											>
												{postResource.error.message}
											</Text>
											<TouchableOpacity
												onPress={() => void refreshPosts()}
												style={{
													marginTop: 12,
													paddingHorizontal: 17,
													paddingVertical: 9,
													borderRadius: 999,
													backgroundColor: colors.accent,
												}}
											>
												<Text
													style={{ color: colors.onAccent, fontWeight: '900' }}
												>
													Retry
												</Text>
											</TouchableOpacity>
										</View>
									) : posts.length ? (
										posts.map((post) => (
											<View key={post.id} style={{ paddingHorizontal: 12, marginBottom: 14 }}>
												<PostCardSection
													post={post}
													isVisible={playingPostId === post.id}
													shouldLoadVideo={loadedPostIds.has(post.id)}
													mediaRef={getMediaRef(post)}
													canModerateCommunityPost={
														community.permissions.canModerate
													}
													communityAudience={communityAudience}
													onCommentClick={setActivePostId}
													onPostDelete={handlePostDelete}
													onAuthorBlocked={(blockedUserId) =>
														void feedService.removePosts(
															(item) => item.userId === blockedUserId
														)
													}
													onPostUpdate={handlePostUpdate}
												/>
												{workspace ? (
													<CommunityPostReactions
														summary={reactions.summaries[post.id]}
														canReact={workspace.permissions['post.react']}
														onReact={(reaction) => reactions.react(post.id, reaction)}
													/>
												) : null}
												{viewerId && (community.membershipState === 'owner' || community.membershipState === 'member') && post.userId === viewerId && post.visibility === 'public' ? (
													<View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
														<TouchableOpacity accessibilityRole="button" onPress={() => {
															setProposalSource({ postId: post.id, communityId: community.id, authorId: viewerId });
															setActiveTab('projects');
														}} style={{ justifyContent: 'center', minHeight: 44, paddingHorizontal: 12 }}>
															<Text style={{ color: colors.accentText, fontWeight: '700' }}>Propose a project</Text>
														</TouchableOpacity>
														<TouchableOpacity accessibilityRole="button" onPress={() => setTaskSource({ postId: post.id, communityId: community.id, authorId: viewerId, postAuthorId: viewerId })}
															style={{ justifyContent: 'center', minHeight: 44, paddingHorizontal: 12 }}>
															<Text style={{ color: colors.accentText, fontWeight: '700' }}>Create a project task</Text>
														</TouchableOpacity>
													</View>
												) : viewerId && (community.membershipState === 'owner' || community.membershipState === 'member') && post.userId && post.visibility === 'public' ? (
													<TouchableOpacity accessibilityRole="button" onPress={() => setTaskSource({ postId: post.id, communityId: community.id, authorId: viewerId, postAuthorId: post.userId })}
														style={{ alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44, paddingHorizontal: 12 }}>
														<Text style={{ color: colors.accentText, fontWeight: '700' }}>Ask to use in a project</Text>
													</TouchableOpacity>
												) : null}
											</View>
										))
									) : (
										<View
											style={{
												margin: 16,
												padding: 28,
												alignItems: 'center',
												borderRadius: 18,
												backgroundColor: colors.surface,
												borderWidth: 1,
												borderColor: colors.border,
											}}
										>
											<MessageCircle size={40} color={colors.accent} />
											<Text
												style={{
													marginTop: 10,
													color: colors.text,
													fontWeight: '900',
												}}
											>
												No posts yet
											</Text>
											<Text style={{ marginTop: 4, color: colors.mutedText }}>
												Start the first community conversation.
											</Text>
										</View>
									)}
								</View>
							) : null}
							{visibleTab === 'events' ? (
								<CommunityEventsWorkspace
									resource={events}
									canCreate={community.permissions.canHostEvent}
									createRequestKey={eventCreateRequestKey}
									onCreateRequestHandled={() => setEventCreateRequestKey(0)}
									onRetry={() => void loadEvents(true)}
									onHost={() => setEventFormTarget({ mode: 'create' })}
									onEdit={(event) => setEventFormTarget({ mode: 'edit', event })}
									onToggleAttendance={async (eventId) => {
										await eventService.toggleCommunityAttendance(
											community.id,
											eventId
										);
										await loadEvents(true);
									}}
									onCancelEvent={async (eventId) => {
										await eventService.cancelEvent(eventId);
										await loadEvents(true);
									}}
									onReport={(event) =>
										setReportTarget({ kind: 'event', event })
									}
									onOpenEvent={handleOpenEvent}
									onShareEvent={(event) => {
										if (event.id) setSharedEvent(event);
									}}
								/>
							) : null}
							{visibleTab === 'polls' ? (
								<CommunityPollsWorkspace
									resource={polls}
									communityId={community.id}
									viewerId={viewerId}
									canCreate={community.permissions.canCreatePoll}
									createRequestKey={pollCreateRequestKey}
									onCreateRequestHandled={() => setPollCreateRequestKey(0)}
									onRetry={() => void loadPolls(true)}
									onCreate={async (draft) =>
										detailService.createPoll(viewerId, {
											communityId: community.id,
											...draft,
										})
									}
									onVote={(pollId, optionIndex) =>
										detailService.votePoll(
											viewerId,
											community.id,
											pollId,
											optionIndex
										)
									}
									onDelete={(poll) =>
										showConfirmation(
											'poll-delete',
											'Delete poll?',
											'This poll and its votes will be permanently removed.',
											poll
										)
									}
									onReport={(poll) => setReportTarget({ kind: 'poll', poll })}
								/>
							) : null}
							{visibleTab === 'projects' ? (
								<View style={{ gap: 12 }}>
									<CommunityProjectProposals key={`${community.id}:${viewerId}`} communityId={community.id}
										initialSourcePostId={initialSourcePostId} onClearSource={() => setProposalSource(null)} />
									{viewerId ? <CommunitySourceRequests key={`sources:${community.id}:${viewerId}`} communityId={community.id} userId={viewerId} /> : null}
									{viewerId ? <CommunityProjectApprovals key={`round3:${community.id}:${viewerId}`} communityId={community.id} /> : null}
									<CommunityProjectsWorkspace communityId={community.id} refreshKey={projectsRefreshKey} />
									{viewerId ? <CommunityContributionRequests key={`contributions:${community.id}:${viewerId}`} communityId={community.id} refreshKey={projectsRefreshKey} /> : null}
								</View>
							) : null}
							{visibleTab === 'learning' ? (
								<CommunityLearningWorkspace key={`${community.id}:${viewerId}`} communityId={community.id} />
							) : null}
							{visibleTab === 'about' ? (
								<CommunityAboutWorkspace
									detail={detailData}
									onOpenProfile={(person) =>
										router.push({
											pathname: '/profile/[username]',
											params: { username: person.userName || person.userId },
										})
									}
									onInvite={handleShare}
								/>
							) : null}
							{visibleTab === 'about' && workspace ? (
								<CommunityWorkspaceSettings communityId={community.id} overview={workspace} onOverviewChange={setWorkspace} />
							) : null}
							{visibleTab === 'about' && workspace?.viewerRole === 'owner' ? (
								<CommunityOwnerCard communityId={community.id} onHandedOver={(overview) => { setWorkspace(overview); void handleRefresh(); }} />
							) : null}
							{visibleTab === 'noticeboard' && workspace ? (
								<CommunityNoticeboardWorkspace communityId={community.id} title={workspaceLabel('noticeboard')} currentUserId={viewerId}
									canCreate={workspace.permissions['notice.create']} canAcknowledge={workspace.permissions['notice.acknowledge']}
									canViewAcknowledgements={workspace.permissions['notice.viewAcknowledgements']} />
							) : null}
							{visibleTab === 'discussions' && workspace ? (
								<CommunityDiscussionsWorkspace communityId={community.id} title={workspaceLabel('discussions')} currentUserId={viewerId}
									canCreate={workspace.permissions['discussion.create']} canReply={workspace.permissions['discussion.reply']}
									canModerate={workspace.permissions['discussion.moderate']} />
							) : null}
							{visibleTab === 'calendar' && workspace ? (
								<CommunityCalendarWorkspace communityId={community.id} title={workspaceLabel('calendar')} onOpenEntry={openCalendarEntry} />
							) : null}
							{visibleTab === 'resources' && workspace ? (
								<CommunityResourcesWorkspace communityId={community.id} title={workspaceLabel('resources')} currentUserId={viewerId}
									canUpload={workspace.permissions['resource.upload']} canManage={workspace.permissions['resource.manage']} />
							) : null}
							{visibleTab === 'forms' && workspace ? (
								<CommunityFormsWorkspace communityId={community.id} title={workspaceLabel('forms')} currentUserId={viewerId}
									canCreate={workspace.permissions['form.create']} canRespond={workspace.permissions['form.respond']}
									canViewResponses={workspace.permissions['form.viewResponses']} />
							) : null}
							{visibleTab === 'committees' && workspace ? (
								<CommunityCommitteesWorkspace communityId={community.id} title={workspaceLabel('committees')}
									canManage={workspace.permissions['committee.manage']}
									members={(members.data && 'items' in members.data ? members.data.items : []).map((member) => ({ userId: member.userId, name: `${member.firstName} ${member.lastName}`.trim() || member.userName || 'Member' }))} />
							) : null}
							{visibleTab === 'search' && workspace ? (
								<CommunitySearchWorkspace communityId={community.id} kinds={searchKinds} onOpenResult={openSearchResult}
									kindLabels={{ posts: workspaceLabel('feed'), members: workspaceLabel('members'), events: workspaceLabel('events'), discussions: workspaceLabel('discussions'), resources: workspaceLabel('resources') }} />
							) : null}
							{visibleTab === 'chats' ? (
								<CommunityChatsWorkspace key={community.id} communityId={community.id} title={community.title} viewerId={viewerId} onOpenTab={setActiveTab} />
							) : null}
							{visibleTab === 'members' ? (
								<CommunityMembersWorkspace
									resource={members}
									canManage={community.permissions.canManageMembers}
									onRetry={() => void loadMembers(true)}
									onLoadMore={() => void loadMoreMembers()}
									onSearch={(search) => void searchMembers(search)}
									onOpenProfile={(member) =>
										router.push({
											pathname: '/profile/[username]',
											params: { username: member.userName || member.userId },
										})
									}
									onManageMember={handleManageMember}
								/>
							) : null}
							{visibleTab === 'members' && workspace?.modules.members && workspace.permissions['directory.view'] ? (
								<CommunityDirectoryWorkspace communityId={community.id} title="Member directory" canJoin={workspace.permissions['directory.join']}
									onOpenProfile={(entry) => openProfileByUserName(entry.userName || entry.userId)} />
							) : null}
						</>
					)}
					<CopyrightFooter />
				</ScrollView>
				</KeyboardSafeView>
			)}

			{createPostVisible && profile && community ? (
				<CreatePostModal
					setTogglePostForm={setCreatePostVisible}
					userProfile={profile}
					communityId={community.id}
					communityName={community.title}
				/>
			) : null}
			{activePost && profile ? (
				<CommentsModal
					post={activePost}
					userId={profile.uid}
					onClose={() => setActivePostId(null)}
					onPostUpdate={handlePostUpdate}
				/>
			) : null}
			{community ? (
				<CommunityDashboardSheet
					visible={dashboardVisible}
					initialTab={dashboardTarget}
					community={community}
					members={members}
					requests={requests}
					dashboard={dashboard}
					feedbackMessage={feedback}
					onClearFeedback={() => setFeedback(null)}
					onClose={handleCloseDashboard}
					onLoadMembers={handleLoadDashboardMembers}
					onLoadRequests={handleLoadDashboardRequests}
					onLoadDashboard={handleLoadDashboard}
					onLoadOlderPosts={() => dashboardService.loadOlderPosts(community.id)}
					onReviewRequest={handleReviewRequest}
					onManageMember={handleManageMember}
					memberActions={memberActions}
					onModerateReports={handleModerateReports}
					onReportPost={(postId) =>
						communityService.reportContent({
							communityId: community.id,
							targetId: postId,
							targetType: 'post',
							reason: 'reported from dashboard',
						})
					}
					onOpenPolls={() => setActiveTab('polls')}
					onOpenSettings={() => setEditVisible(true)}
				/>
			) : null}
			{community && detailData ? (
				<EditCommunityModal
					visible={editVisible}
					community={community}
					categories={categories}
					rules={detailData.rules}
					onClose={() => setEditVisible(false)}
					onSave={handleUpdateCommunity}
					onDelete={() => {
						setEditVisible(false);
						handleRequestDelete();
					}}
				/>
			) : null}
			{dashboardVisible ? null : memberActions}
			<CustomModal
				visible={Boolean(feedback) && !dashboardVisible}
				title="Community"
				message={feedback ?? ''}
				type="info"
				onClose={() => setFeedback(null)}
			/>
			<CustomModal
				visible={confirmation.visible}
				title={confirmation.title}
				message={confirmation.message}
				type={confirmation.action === 'leave' ? 'warning' : 'danger'}
				confirmText={
					confirmation.action === 'leave' ? 'Leave community' : 'Delete'
				}
				cancelText="Cancel"
				isLoading={busy}
				onConfirm={() => void handleConfirm()}
				onCancel={() => setConfirmation(INITIAL_CONFIRMATION)}
				onClose={() => setConfirmation(INITIAL_CONFIRMATION)}
			/>
			<CommunityReportModal
				visible={reportTarget !== null}
				title={
					reportTarget?.kind === 'poll'
						? 'Report poll'
						: reportTarget?.kind === 'event'
							? 'Report event'
							: 'Report community'
				}
				subjectLabel={
					reportTarget?.kind === 'poll'
						? reportTarget.poll.question
						: reportTarget?.kind === 'event'
							? reportTarget.event.title
							: (community?.title ?? '')
				}
				childSafetyTarget={
					community && reportTarget
						? {
								type:
									reportTarget.kind === 'event'
										? 'event'
										: reportTarget.kind === 'community'
											? 'community'
											: 'other',
								id:
									reportTarget.kind === 'event'
										? reportTarget.event.id || community.id
										: reportTarget.kind === 'poll'
											? reportTarget.poll.id || community.id
											: community.id,
								parentId: community.id,
								routePath: `/communities/${community.slug || community.id}`,
							}
						: undefined
				}
				onClose={() => setReportTarget(null)}
				onSubmit={handleSubmitReport}
			/>
			{community ? (
				<ShareContentSheet
					visible={shareVisible}
					currentUserId={viewerId}
					contentLabel="Community"
					title={community.title}
					message={`Join ${community.title} on Ourlime:\n${deepLinkService.getCommunityShareUrl(community.slug || community.id)}`}
					url={deepLinkService.getCommunityShareUrl(community.slug || community.id)}
					onClose={() => setShareVisible(false)}
				/>
			) : null}
			{sharedEvent?.id ? (
				<ShareContentSheet
					visible
					currentUserId={viewerId}
					contentLabel="Event"
					title={sharedEvent.title}
					message={`${sharedEvent.title}
${deepLinkService.getEventShareUrl(sharedEvent.id)}`}
					url={deepLinkService.getEventShareUrl(sharedEvent.id)}
					onClose={() => setSharedEvent(null)}
				/>
			) : null}
			<IdentityVerificationModal
				isOpen={isVerificationModalOpen}
				onClose={() => setIsVerificationModalOpen(false)}
				verificationStatus={profile?.verificationStatus}
				message={POST_VERIFICATION_REQUIRED_MESSAGE}
			/>
			{community ? (
				<CreateEventModal
					visible={eventFormTarget !== null}
					communityVariantId={community.id}
					event={eventFormTarget?.mode === 'edit' ? eventFormTarget.event : undefined}
					onClose={() => setEventFormTarget(null)}
					onCreated={() => {
						setEventFormTarget(null);
						void loadEvents(true);
					}}
				/>
			) : null}
			{activeTaskSource ? <CommunityTaskConversionSheet key={`${activeTaskSource.authorId}:${activeTaskSource.communityId}:${activeTaskSource.postId}`}
				communityId={activeTaskSource.communityId} postId={activeTaskSource.postId} userId={activeTaskSource.authorId} onClose={() => setTaskSource(null)}
				mode={activeTaskSource.postAuthorId === activeTaskSource.authorId ? 'direct' : 'request'} /> : null}
		</SafeAreaView>
	);
}
