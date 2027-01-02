import type { Href } from 'expo-router';
import type {
	NativePushDestinationKind,
	NotificationType,
	PushOnlyNotificationType,
} from '@/lib/types/notification';
import { groupChatCallRoute, groupChatMessageRoute, groupChatRoute, isGroupChatId } from '@/lib/navigation/groupChatRoutes';
import { businessChatRoute } from '@/lib/navigation/businessChatRoutes';
import { deepLinkService } from '@/lib/services/DeepLinkService';

export type NotificationDestinationInput = {
	schemaVersion?: string;
	destinationKind?: NativePushDestinationKind;
	notificationId?: string;
	type?: NotificationType | PushOnlyNotificationType | string;
	senderId?: string;
	sourceUserId?: string;
	userName?: string;
	sourceUserName?: string;
	communityId?: string;
	projectId?: string;
	postId?: string;
	limeId?: string;
	reelId?: string;
	reportId?: string;
	eventId?: string;
	requestId?: string;
	contentId?: string;
	contentType?: string;
	chatId?: string;
	/** The message inside chatId that the notice is about. */
	messageId?: string;
	callId?: string;
	callType?: string;
	profileUserId?: string;
	rootCommentId?: string;
	commentId?: string;
	replyId?: string;
	parentReplyId?: string;
	taskId?: string;
	marketplaceListingId?: string;
	blogId?: string;
	courseId?: string;
	childSafetyReportId?: string;
	childSafetyReviewerView?: string;
	supportTicketId?: string;
	supportStaffView?: string;
	versionCode?: string;
	path?: string;
	actionUrl?: string;
};

type NavigationDestinationResult = {
	behavior: 'navigate';
	route: Href;
	fallbackRoute: Href;
	notificationId?: string;
	peerId?: string;
};

type CallDestinationResult = {
	behavior: 'call';
	route: Href;
	fallbackRoute: Href;
	notificationId?: string;
	peerId?: string;
	callId: string;
};

/** Opens the in-app update sheet instead of navigating (works before sign-in). */
type AppUpdateDestinationResult = {
	behavior: 'app_update';
	route: Href;
	fallbackRoute: Href;
	notificationId?: string;
	peerId?: string;
	versionCode: number | null;
};

export type NotificationDestinationResult =
	| NavigationDestinationResult
	| CallDestinationResult
	| AppUpdateDestinationResult;

type UnknownDestinationSource = {
	schemaVersion?: unknown;
	destinationKind?: unknown;
	notificationId?: unknown;
	type?: unknown;
	notificationType?: unknown;
	senderId?: unknown;
	sourceUserId?: unknown;
	callerId?: unknown;
	userName?: unknown;
	sourceUserName?: unknown;
	communityId?: unknown;
	projectId?: unknown;
	postId?: unknown;
	limeId?: unknown;
	reelId?: unknown;
	reportId?: unknown;
	eventId?: unknown;
	requestId?: unknown;
	contentId?: unknown;
	contentType?: unknown;
	chatId?: unknown;
	messageId?: unknown;
	callId?: unknown;
	callType?: unknown;
	path?: unknown;
	actionUrl?: unknown;
	profileUserId?: unknown;
	rootCommentId?: unknown;
	commentId?: unknown;
	replyId?: unknown;
	parentReplyId?: unknown;
	taskId?: unknown;
	marketplaceListingId?: unknown;
	blogId?: unknown;
	courseId?: unknown;
	childSafetyReportId?: unknown;
	childSafetyReviewerView?: unknown;
	supportTicketId?: unknown;
	supportStaffView?: unknown;
	versionCode?: unknown;
};

const DESTINATION_KINDS: readonly NativePushDestinationKind[] = [
	'notifications',
	'profile',
	'post',
	'chat',
	'call',
	'community',
	'community_requests',
	'community_reports',
	'project',
	'admin_testers',
	'admin_report',
	'content',
	'lime',
	'event',
	'marketplace_listing',
	'blog',
	'course',
	'child_safety_case',
	'support_ticket',
	'app_update',
];

/** Notices that open the task they are about. A mention elsewhere (a post, a lime) carries no project. */
const PROJECT_TASK_TYPES: readonly string[] = ['task_assigned', 'mention', 'project_update', 'project_reminder'];

/** Notices about one message of a group chat. */
const GROUP_MESSAGE_NOTICES: readonly string[] = ['group_event', 'group_announcement_reply'];

export class NotificationDestinationRegistry {
	private static instance: NotificationDestinationRegistry;

	private constructor() {}

	public static getInstance(): NotificationDestinationRegistry {
		if (!NotificationDestinationRegistry.instance)
			NotificationDestinationRegistry.instance =
				new NotificationDestinationRegistry();
		return NotificationDestinationRegistry.instance;
	}

	public normalize(value: unknown): NotificationDestinationInput {
		if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
		const source = value as UnknownDestinationSource;
		const destinationKindValue = this.readString(source.destinationKind);
		const destinationKind = DESTINATION_KINDS.includes(
			destinationKindValue as NativePushDestinationKind
		)
			? (destinationKindValue as NativePushDestinationKind)
			: undefined;
		return {
			schemaVersion: this.readString(source.schemaVersion),
			destinationKind,
			notificationId: this.readString(source.notificationId),
			type:
				this.readString(source.type) ||
				this.readString(source.notificationType),
			senderId: this.readString(source.senderId),
			sourceUserId:
				this.readString(source.sourceUserId) ||
				this.readString(source.callerId),
			userName: this.readString(source.userName),
			sourceUserName: this.readString(source.sourceUserName),
			communityId: this.readString(source.communityId),
			projectId: this.readString(source.projectId),
			postId: this.readString(source.postId),
			limeId: this.readString(source.limeId),
			reelId: this.readString(source.reelId),
			reportId: this.readString(source.reportId),
			eventId: this.readString(source.eventId),
			requestId: this.readString(source.requestId),
			contentId: this.readString(source.contentId),
			contentType: this.readString(source.contentType),
			chatId: this.readString(source.chatId),
			messageId: this.readString(source.messageId),
			callId: this.readString(source.callId),
			callType: this.readString(source.callType),
			path: this.readString(source.path),
			actionUrl: this.readString(source.actionUrl),
			profileUserId: this.readString(source.profileUserId),
			rootCommentId: this.readString(source.rootCommentId),
			commentId: this.readString(source.commentId),
			replyId: this.readString(source.replyId),
			parentReplyId: this.readString(source.parentReplyId),
			taskId: this.readString(source.taskId),
			marketplaceListingId: this.readString(source.marketplaceListingId),
			blogId: this.readString(source.blogId),
			courseId: this.readString(source.courseId),
			childSafetyReportId: this.readString(source.childSafetyReportId),
			childSafetyReviewerView: this.readString(source.childSafetyReviewerView),
			supportTicketId: this.readString(source.supportTicketId),
			supportStaffView: this.readString(source.supportStaffView),
			versionCode: this.readString(source.versionCode),
		};
	}

	public resolve(
		data: NotificationDestinationInput
	): NotificationDestinationResult {
		const fallbackRoute = this.notificationsRoute(data.notificationId);
		const type = data.type ?? '';
		const peerId = data.chatId || data.senderId || data.sourceUserId;

		if (type === 'app_update' || data.destinationKind === 'app_update') {
			const versionCode = Number(data.versionCode);
			return {
				behavior: 'app_update',
				route: fallbackRoute,
				fallbackRoute,
				notificationId: data.notificationId,
				versionCode:
					Number.isSafeInteger(versionCode) && versionCode > 0 ? versionCode : null,
			};
		}
		if (type === 'draft_reminder') {
			return this.navigate(
				data.contentType === 'lime'
					? { pathname: '/(tabs)/Limes', params: { drafts: '1' } }
					: { pathname: '/(tabs)', params: { drafts: 'post' } },
				fallbackRoute,
				data
			);
		}
		if (
			(type === 'incoming_call' || data.destinationKind === 'call') &&
			data.callId
		) {
			return {
				behavior: 'call',
				route: this.chatRouteOr(peerId, fallbackRoute),
				fallbackRoute,
				notificationId: data.notificationId,
				peerId,
				callId: data.callId,
			};
		}
		// A Community chat's message. Before every branch that reads chatId as a person's ID or opens the Community itself.
		const standaloneChatId = this.standaloneChatIdOf(data.path || data.actionUrl);
		// A notice about one message (an event, an answer to an announcement) opens at it; a new message opens its chat.
		const isAboutGroupMessage = GROUP_MESSAGE_NOTICES.includes(type) || (data.destinationKind === 'community' && type !== '' && type !== 'group_message');
		if (data.chatId && data.messageId && isAboutGroupMessage) {
			return this.navigate(groupChatMessageRoute(data.chatId, data.messageId), fallbackRoute, data);
		}
		if (type === 'group_message' || standaloneChatId || (data.destinationKind === 'community' && data.chatId)) {
			const groupChatId = data.chatId || standaloneChatId || this.groupChatIdOf(data.path || data.actionUrl);
			// A group call: the chat asks whether to join.
			if (groupChatId && data.callId) return this.navigate(groupChatCallRoute(groupChatId, data.callId), fallbackRoute, data);
			return this.navigate(groupChatId ? groupChatRoute(groupChatId) : null, fallbackRoute, data);
		}
		// A buyer or a seller wrote about a listing.
		if (type === 'business_message' && data.sourceUserId) {
			return this.navigate(businessChatRoute(data.sourceUserId), fallbackRoute, data);
		}
		if (type === 'message' || data.destinationKind === 'chat') {
			return this.navigate(
				this.chatRouteOr(peerId, fallbackRoute),
				fallbackRoute,
				data,
				peerId
			);
		}
		if (
			type === 'voice_call' ||
			type === 'video_call' ||
			type === 'call_state'
		) {
			return this.navigate(
				this.chatRouteOr(peerId, fallbackRoute),
				fallbackRoute,
				data,
				peerId
			);
		}

		// A removal notice opens Notifications with the appeal form for that content (website /notifications?removalId=).
		if (type === 'content_deleted_by_admin' && data.contentId) {
			return this.navigate(`/notifications?removalId=${encodeURIComponent(data.contentId)}`, fallbackRoute, data);
		}
		// Job applications, interviews and review results carry only a link. Before the push's generic "notifications" kind,
		// which would stop at the list.
		const jobLink = [data.path, data.actionUrl].find((link) => /^\/(?:profile\/)?jobs(?:[/?]|$)/.test(link ?? ''));
		if (jobLink) {
			const jobDestination = deepLinkService.resolve(jobLink);
			if (jobDestination.kind === 'internal') return this.navigate(jobDestination.route as Href, fallbackRoute, data);
		}
		if (type === 'community_removed' || type === 'event_cancelled') {
			return this.navigate(fallbackRoute, fallbackRoute, data);
		}
		// A project asking a Community to sponsor it: the owner and admins decide on the Community's Projects tab.
		// Checked before the push's generic "notifications" kind so a tapped push opens the same place.
		if (type === 'community_project_link') {
			const linkCommunityId =
				data.communityId ||
				this.pathSegment(data.path || data.actionUrl, '/communities/');
			return this.navigate(
				linkCommunityId
					? {
							pathname: '/communities/[id]',
							params: { id: linkCommunityId, tab: 'projects' },
						}
					: null,
				fallbackRoute,
				data
			);
		}
		// eProjects Phase 3: a client or reviewer's notice opens the review page (they are not project members, so the
		// notice carries no projectId); a notice to members about a deliverable, change request or question opens the project.
		if (type === 'project_review') {
			const reviewProjectId = this.pathSegment(data.path || data.actionUrl, '/projectManagement/');
			// A plain path (the generated typed routes learn about the review screen when Metro next starts).
			return this.navigate(
				reviewProjectId ? (`/projectManagement/${encodeURIComponent(reviewProjectId)}/review` as Href) : null,
				fallbackRoute,
				data
			);
		}
		// A group somebody suggested, or an invitation into the Community: no chat to open, so its chats. Before the push's
		// generic "notifications" kind and the Community's own join requests.
		const chatsCommunityId = /^\/communities\/([A-Za-z0-9_-]+)\?tab=chats$/.exec(data.path || data.actionUrl || '')?.[1];
		if (chatsCommunityId) {
			return this.navigate({ pathname: '/communities/[id]', params: { id: chatsCommunityId, tab: 'chats' } }, fallbackRoute, data);
		}
		// Community workspace notifications (functions/src/CommunityWorkspaceModules.ts): open the Community on the named tab.
		if (type === 'community_notice' || type === 'community_discussion_reply' || type === 'community_committee_added') {
			const link = (data.path || data.actionUrl || '').match(/^\/communities\/([A-Za-z0-9_-]+)(?:\?tab=([a-z]+))?$/);
			if (link) {
				return this.navigate({ pathname: '/communities/[id]', params: { id: link[1], ...(link[2] ? { tab: link[2] } : {}) } }, fallbackRoute, data);
			}
		}
		// Anything about one task opens that task. Before the push's generic "notifications" kind, which would stop at the list.
		const projectTask = this.projectTaskOf(data);
		if (projectTask && (PROJECT_TASK_TYPES.includes(type) || data.destinationKind === 'project')) {
			return this.navigate({ pathname: '/projectManagement/[id]', params: { id: projectTask.projectId, task: projectTask.taskId } }, fallbackRoute, data);
		}
		if (type === 'task_assigned' || type === 'project_reminder') {
			// A personal reminder or the day's list has no task: My work shows both.
			return this.navigate(data.projectId ? { pathname: '/projectManagement/[id]', params: { id: data.projectId } } : '/projectManagement', fallbackRoute, data);
		}
		if (type === 'project_update') {
			const path = data.path || data.actionUrl || '';
			const proposalCommunityId = path.match(/^\/communities\/([A-Za-z0-9_-]+)\?tab=projects$/)?.[1];
			if (proposalCommunityId) {
				return this.navigate({ pathname: '/communities/[id]', params: { id: proposalCommunityId, tab: 'projects' } }, fallbackRoute, data);
			}
			return this.navigate(
				data.projectId
					? { pathname: '/projectManagement', params: { projectId: data.projectId } }
					: '/projectManagement',
				fallbackRoute,
				data
			);
		}
		if (type === 'beta_management') {
			const path = data.path || data.actionUrl || '';
			const isAdministratorAlert =
				data.destinationKind === 'admin_testers' ||
				path.includes('/admin/testers') ||
				path.includes('/profile/admin/testers');
			return this.navigate(
				isAdministratorAlert ? '/admin/testers' : null,
				fallbackRoute,
				data
			);
		}

		if (
			(type === 'child_safety_case' ||
				data.destinationKind === 'child_safety_case') &&
			(data.childSafetyReportId || data.reportId)
		) {
			const childSafetyReportId =
				data.childSafetyReportId || data.reportId || '';
			return this.navigate(
				(data.childSafetyReviewerView === 'true'
					? `/help/child-safety/review/${encodeURIComponent(childSafetyReportId)}`
					: `/help/child-safety/reports/${encodeURIComponent(childSafetyReportId)}`) as Href,
				fallbackRoute,
				data
			);
		}
		if (
			(type === 'support_ticket' ||
				data.destinationKind === 'support_ticket') &&
			data.supportTicketId &&
			// E-Hub enquiry notices reuse the support_ticket type; their path opens the enquiry inbox below.
			!(data.path || '').startsWith('/profile/ehub/')
		) {
			return this.navigate(
				(data.supportStaffView === 'true'
					? `/help/tickets/staff/${encodeURIComponent(data.supportTicketId)}`
					: `/help/tickets/${encodeURIComponent(data.supportTicketId)}`) as Href,
				fallbackRoute,
				data
			);
		}
		const quotePath = data.path || data.actionUrl || '';
		if (type === 'support_ticket' && quotePath.startsWith('/profile/ehub/enquiries?tab=quotes&')) {
			const destination = deepLinkService.resolve(quotePath);
			if (destination.kind === 'internal') return this.navigate(destination.route as Href, fallbackRoute, data);
		}
		if (data.destinationKind === 'notifications')
			return this.navigate(fallbackRoute, fallbackRoute, data);
		if (data.destinationKind === 'event' && data.eventId)
			return this.navigate(
				{ pathname: '/events/[id]', params: { id: data.eventId } },
				fallbackRoute,
				data
			);
		if (
			data.destinationKind === 'marketplace_listing' &&
			data.marketplaceListingId
		)
			return this.navigate(
				{
					pathname: '/market',
					params: { productId: data.marketplaceListingId },
				},
				fallbackRoute,
				data
			);
		if (data.destinationKind === 'blog' && data.blogId)
			return this.navigate(
				{ pathname: '/blogs/[id]', params: { id: data.blogId } },
				fallbackRoute,
				data
			);
		if (data.destinationKind === 'course' && data.courseId)
			return this.navigate(
				{ pathname: '/eLearning', params: { courseId: data.courseId } },
				fallbackRoute,
				data
			);

		const limeId =
			data.limeId ||
			data.reelId ||
			this.pathSegment(data.path || data.actionUrl, '/limes/');
		if (data.destinationKind === 'lime' || limeId) {
			const params: {
				limeId?: string;
				openComments?: string;
				commentId?: string;
				replyId?: string;
			} = {};
			if (limeId) params.limeId = limeId;
			if (type === 'comment' || type === 'mention') params.openComments = '1';
			if (data.commentId) params.commentId = data.commentId;
			if (data.replyId) params.replyId = data.replyId;
			return this.navigate(
				{ pathname: '/(tabs)/Limes', params },
				fallbackRoute,
				data
			);
		}
		if (
			data.destinationKind === 'project' ||
			(type === 'mention' && data.projectId)
		) {
			const params: { projectId?: string } = {};
			if (data.projectId) params.projectId = data.projectId;
			return this.navigate(
				{ pathname: '/projectManagement', params },
				fallbackRoute,
				data
			);
		}
		if (
			type === 'like' ||
			type === 'comment' ||
			type === 'repost' ||
			type === 'mention' ||
			data.destinationKind === 'post'
		) {
			const postId =
				data.postId || this.pathSegment(data.path || data.actionUrl, '/post/');
			const params: {
				id: string;
				openComments?: string;
				rootCommentId?: string;
				commentId?: string;
				replyId?: string;
				parentReplyId?: string;
				notificationId?: string;
			} | null = postId ? { id: postId } : null;
			if (
				params &&
				(type === 'comment' ||
					data.contentType === 'comment' ||
					data.contentType === 'reply' ||
					data.commentId ||
					data.replyId ||
					data.rootCommentId)
			)
				params.openComments = '1';
			if (params && data.rootCommentId)
				params.rootCommentId = data.rootCommentId;
			if (params && data.commentId) params.commentId = data.commentId;
			if (params && data.replyId) params.replyId = data.replyId;
			if (params && data.parentReplyId)
				params.parentReplyId = data.parentReplyId;
			if (params && data.notificationId)
				params.notificationId = data.notificationId;
			return this.navigate(
				params ? { pathname: '/post/[id]', params } : null,
				fallbackRoute,
				data
			);
		}

		if (
			type === 'friend_request' ||
			type === 'friend_accepted' ||
			type === 'friend_declined' ||
			type === 'follow' ||
			data.destinationKind === 'profile'
		) {
			const profilePath = data.path || data.actionUrl;
			const profileIdentifier =
				data.userName ||
				data.sourceUserName ||
				data.profileUserId ||
				data.sourceUserId ||
				this.pathSegment(profilePath, '/profile/viewOtherProfile/') ||
				this.pathSegment(profilePath, '/profile/');
			return this.navigate(
				profileIdentifier
					? {
							pathname: '/profile/[username]',
							params: { username: profileIdentifier },
						}
					: null,
				fallbackRoute,
				data
			);
		}

		const communityId =
			data.communityId ||
			this.pathSegment(data.path || data.actionUrl, '/communities/');
		if (
			type === 'community_join_request' ||
			data.destinationKind === 'community_requests'
		) {
			return this.navigate(
				communityId
					? {
							pathname: '/communities/[id]',
							params: { id: communityId, dashboard: 'requests' },
						}
					: null,
				fallbackRoute,
				data
			);
		}
		if (
			type === 'community_report' ||
			data.destinationKind === 'community_reports'
		) {
			if (communityId)
				return this.navigate(
					{
						pathname: '/communities/[id]',
						params: { id: communityId, dashboard: 'reports' },
					},
					fallbackRoute,
					data
				);
			if (data.reportId)
				return this.navigate(
					{
						pathname: '/admin/reports/[reportId]',
						params: { reportId: data.reportId },
					},
					fallbackRoute,
					data
				);
			return this.navigate(fallbackRoute, fallbackRoute, data);
		}
		if (
			type === 'community_invite' ||
			type === 'community_accepted' ||
			type === 'community_rejected' ||
			type === 'role_change' ||
			data.destinationKind === 'community'
		) {
			return this.navigate(
				communityId
					? { pathname: '/communities/[id]', params: { id: communityId } }
					: null,
				fallbackRoute,
				data
			);
		}
		if (type === 'project_invite') {
			return this.navigate(
				data.projectId
					? {
							pathname: '/projectManagement',
							params: {
								projectId: data.projectId,
								...(data.taskId ? { taskId: data.taskId } : {}),
							},
						}
					: '/projectManagement',
				fallbackRoute,
				data
			);
		}
		if (data.destinationKind === 'admin_testers')
			return this.navigate('/admin/testers', fallbackRoute, data);
		if (data.destinationKind === 'admin_report' && data.reportId)
			return this.navigate(
				{
					pathname: '/admin/reports/[reportId]',
					params: { reportId: data.reportId },
				},
				fallbackRoute,
				data
			);

		const path = data.path || data.actionUrl;
		if (path && path !== '/' && path !== '/notifications') {
			const resolution = deepLinkService.resolve(path);
			if (resolution.kind === 'internal')
				return this.navigate(resolution.route as Href, fallbackRoute, data);
		}
		return this.navigate(fallbackRoute, fallbackRoute, data);
	}

	// Branches pass null instead of `cond ? route : fallbackRoute`: with the
	// generated typed routes, a ternary of two Href values exceeds TypeScript's
	// union size limit (TS2590), so the fallback is resolved here with an if.
	private navigate(
		route: Href | null,
		fallbackRoute: Href,
		data: NotificationDestinationInput,
		peerId?: string
	): NotificationDestinationResult {
		let resolvedRoute: Href = fallbackRoute;
		if (route) resolvedRoute = route;
		return {
			behavior: 'navigate',
			route: resolvedRoute,
			fallbackRoute,
			notificationId: data.notificationId,
			peerId,
		};
	}

	private notificationsRoute(notificationId?: string): Href {
		return (
			notificationId
				? { pathname: '/notifications', params: { notificationId } }
				: '/notifications'
		) as Href;
	}

	private chatRoute(peerId: string): Href {
		return { pathname: '/chat/[id]', params: { id: peerId } };
	}

	private chatRouteOr(peerId: string | undefined, fallbackRoute: Href): Href {
		if (peerId) return this.chatRoute(peerId);
		return fallbackRoute;
	}

	/** The project and task a notice is about, from its link or its fields. */
	private projectTaskOf(data: NotificationDestinationInput): { projectId: string; taskId: string } | null {
		for (const link of [data.path, data.actionUrl]) {
			const [, projectId, query] = /^\/projectManagement\/([A-Za-z0-9_-]+)\?([^#]*)/.exec(link ?? '') ?? [];
			const taskId = /(?:^|&)task=([A-Za-z0-9_-]+)(?:&|$)/.exec(query ?? '')?.[1];
			if (projectId && taskId) return { projectId, taskId };
		}
		return data.projectId && data.taskId ? { projectId: data.projectId, taskId: data.taskId } : null;
	}

	/** The chat in "/communities/{id}?tab=chats&chat={chatId}". */
	private groupChatIdOf(link: string | undefined): string {
		return /^\/communities\/[^?#]*\?(?:[^#]*&)?chat=([A-Za-z0-9_-]+)(?:[&#]|$)/.exec(link ?? '')?.[1] ?? '';
	}

	/** The chat in "/messages?chat={chatId}". A person's id in the same place is not a UUID. */
	private standaloneChatIdOf(link: string | undefined): string {
		const id = /^\/messages\?(?:[^#]*&)?chat=([^&#]+)/.exec(link ?? '')?.[1] ?? '';
		return isGroupChatId(id) ? id : '';
	}

	private readString(value: unknown): string {
		return typeof value === 'string' ? value.trim() : '';
	}

	private pathSegment(value: string | undefined, prefix: string): string {
		if (!value?.startsWith(prefix)) return '';
		return decodeURIComponent(
			value.slice(prefix.length).split(/[/?#]/)[0] || ''
		);
	}
}

export const notificationDestinationRegistry =
	NotificationDestinationRegistry.getInstance();
