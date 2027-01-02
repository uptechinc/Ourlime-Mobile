const { describe, expect, test, mock } = require('bun:test');

mock.module('react-native', () => ({
	Platform: { OS: 'ios' },
	NativeModules: {},
	TurboModuleRegistry: { get: () => null },
	Share: { share: async () => ({ action: 'sharedAction' }), sharedAction: 'sharedAction' },
}));

mock.module('@react-native-async-storage/async-storage', () => ({
	default: {
		getItem: async () => null,
		setItem: async () => {},
		removeItem: async () => {},
	},
}));

mock.module('expo-constants', () => ({
	default: {
		executionEnvironment: 'bare',
		appOwnership: null,
		expoConfig: {},
	},
	ExecutionEnvironment: {
		StoreClient: 'storeClient',
	},
}));

const {
	notificationDestinationRegistry,
} = require('./NotificationDestinationRegistry');

describe('NotificationDestinationRegistry', () => {
	test('job notices open the job screens, also from a push of the generic kind', () => {
		const open = (data) => notificationDestinationRegistry.resolve(notificationDestinationRegistry.normalize({ destinationKind: 'notifications', ...data })).route;
		expect(open({ path: '/profile/jobs/my-applications' })).toBe('/jobs/applications');
		expect(open({ destinationKind: 'content', path: '/profile/jobs/manage' })).toBe('/jobs/manage');
		expect(open({ path: '/jobs/abc' })).toBe('/jobs/abc');
		expect(open({ path: '/profile/jobsmith' })).toBe('/notifications');
	});

	for (const type of ['community_removed', 'event_cancelled']) {
		test(`${type} falls back to Notifications`, () => {
			const result = notificationDestinationRegistry.resolve({ type });
			expect(result.behavior).toBe('navigate');
			expect(result.route).toBe('/notifications');
		});
	}

	for (const type of [
		'friend_request',
		'friend_accepted',
		'friend_declined',
		'follow',
	]) {
		test(`${type} opens the actor profile`, () => {
			const result = notificationDestinationRegistry.resolve({
				type,
				sourceUserId: 'actor-1',
			});
			expect(result.route).toEqual({
				pathname: '/profile/[username]',
				params: { username: 'actor-1' },
			});
		});
	}

	for (const type of ['like', 'comment', 'repost', 'mention']) {
		test(`${type} opens its post`, () => {
			const result = notificationDestinationRegistry.resolve({
				type,
				postId: 'post-1',
			});
			expect(result.route).toEqual({
				pathname: '/post/[id]',
				params:
					type === 'comment'
						? { id: 'post-1', openComments: '1' }
						: { id: 'post-1' },
			});
		});
	}

	test('comment notifications open and focus their thread', () => {
		const result = notificationDestinationRegistry.resolve({
			type: 'comment',
			postId: 'post-1',
			rootCommentId: 'comment-1',
			replyId: 'reply-1',
			notificationId: 'notification-1',
		});
		expect(result.route).toEqual({
			pathname: '/post/[id]',
			params: {
				id: 'post-1',
				openComments: '1',
				rootCommentId: 'comment-1',
				replyId: 'reply-1',
				notificationId: 'notification-1',
			},
		});
	});

	test('entity metadata overrides a broad engagement type', () => {
		expect(
			notificationDestinationRegistry.resolve({
				type: 'mention',
				destinationKind: 'project',
				projectId: 'project-1',
				taskId: 'task-1',
			}).route
		).toEqual({
			pathname: '/projectManagement/[id]',
			params: { id: 'project-1', task: 'task-1' },
		});
		expect(
			notificationDestinationRegistry.resolve({
				type: 'comment',
				destinationKind: 'lime',
				limeId: 'lime-1',
				commentId: 'comment-1',
			}).route
		).toEqual({
			pathname: '/(tabs)/Limes',
			params: { limeId: 'lime-1', openComments: '1', commentId: 'comment-1' },
		});
		expect(
			notificationDestinationRegistry.resolve({
				type: 'friend_accepted',
				destinationKind: 'post',
				postId: 'post-1',
			}).route
		).toEqual({ pathname: '/post/[id]', params: { id: 'post-1' } });
	});

	test('restricted child-safety alerts distinguish reporter and reviewer workspaces', () => {
		const reporter = notificationDestinationRegistry.resolve({
			type: 'child_safety_case',
			childSafetyReportId: 'case-1',
		});
		const reviewer = notificationDestinationRegistry.resolve({
			type: 'child_safety_case',
			childSafetyReportId: 'case-1',
			childSafetyReviewerView: 'true',
		});
		expect(reporter.route).toBe('/help/child-safety/reports/case-1');
		expect(reviewer.route).toBe('/help/child-safety/review/case-1');
	});

	test('support alerts open requester or staff ticket workspaces', () => {
		expect(
			notificationDestinationRegistry.resolve({
				type: 'support_ticket',
				supportTicketId: 'ticket-1',
			}).route
		).toBe('/help/tickets/ticket-1');
		expect(
			notificationDestinationRegistry.resolve({
				type: 'support_ticket',
				supportTicketId: 'ticket-1',
				supportStaffView: 'true',
			}).route
		).toBe('/help/tickets/staff/ticket-1');
	});

	test('E-Hub enquiry notices open the enquiry inbox, not a support ticket', () => {
		const route = notificationDestinationRegistry.resolve(notificationDestinationRegistry.normalize({
			type: 'support_ticket',
			supportTicketId: 'enquiry-1',
			path: '/profile/ehub/enquiries?mode=sent',
		})).route;
		expect(JSON.stringify(route)).toContain('/ehub/enquiries');
		expect(JSON.stringify(route)).not.toContain('/help/tickets');
	});

	test('an EHub quote push preserves the private quote route', () => {
		const input = notificationDestinationRegistry.normalize({
			type: 'support_ticket',
			destinationKind: 'notifications',
			path: '/profile/ehub/enquiries?tab=quotes&mode=sent&quote=quote-1',
		});
		const result = notificationDestinationRegistry.resolve(input);
		expect(result.route).toContain('/ehub/enquiries');
		expect(result.route).toContain('tab=quotes');
		expect(result.route).toContain('quote=quote-1');
	});

	test('a project proposal decision opens the Community Projects tab', () => {
		const input = notificationDestinationRegistry.normalize({
			type: 'project_update',
			destinationKind: 'notifications',
			path: '/communities/community-1?tab=projects',
		});
		expect(notificationDestinationRegistry.resolve(input).route).toEqual({
			pathname: '/communities/[id]', params: { id: 'community-1', tab: 'projects' },
		});
	});

	test('messages open the peer chat', () => {
		expect(
			notificationDestinationRegistry.resolve({
				type: 'message',
				senderId: 'user-1',
			}).route
		).toEqual({ pathname: '/chat/[id]', params: { id: 'user-1' } });
	});

	test('live calls are delegated to the call overlay', () => {
		const result = notificationDestinationRegistry.resolve({
			type: 'incoming_call',
			callId: 'call-1',
			sourceUserId: 'user-1',
		});
		expect(result.behavior).toBe('call');
		expect(result.callId).toBe('call-1');
		expect(result.route).toEqual({
			pathname: '/chat/[id]',
			params: { id: 'user-1' },
		});
	});

	test('community requests and reports open their dashboard workspaces', () => {
		expect(
			notificationDestinationRegistry.resolve({
				type: 'community_join_request',
				communityId: 'community-1',
			}).route
		).toEqual({
			pathname: '/communities/[id]',
			params: { id: 'community-1', dashboard: 'requests' },
		});
		expect(
			notificationDestinationRegistry.resolve({
				type: 'community_report',
				communityId: 'community-1',
			}).route
		).toEqual({
			pathname: '/communities/[id]',
			params: { id: 'community-1', dashboard: 'reports' },
		});
	});

	test("project link requests open the Community's Projects tab, from the list or a push", () => {
		const projectsTab = {
			pathname: '/communities/[id]',
			params: { id: 'community-1', tab: 'projects' },
		};
		expect(
			notificationDestinationRegistry.resolve({
				type: 'community_project_link',
				communityId: 'community-1',
			}).route
		).toEqual(projectsTab);
		expect(
			notificationDestinationRegistry.resolve(
				notificationDestinationRegistry.normalize({
					type: 'community_project_link',
					destinationKind: 'notifications',
					path: '/communities/community-1?tab=projects',
				})
			).route
		).toEqual(projectsTab);
		expect(
			notificationDestinationRegistry.resolve({ type: 'community_project_link' }).route
		).toBe('/notifications');
	});

	test('eProjects Phase 3: review notices open the review page; project updates open the project', () => {
		expect(
			notificationDestinationRegistry.resolve(
				notificationDestinationRegistry.normalize({
					type: 'project_review',
					destinationKind: 'content',
					actionUrl: '/projectManagement/p1/review',
				})
			).route
		).toBe('/projectManagement/p1/review');
		expect(notificationDestinationRegistry.resolve({ type: 'project_review' }).route).toBe('/notifications');
		expect(
			notificationDestinationRegistry.resolve({ type: 'project_update', projectId: 'p1' }).route
		).toEqual({ pathname: '/projectManagement', params: { projectId: 'p1' } });
	});

	test('watched task notices open the project task directly', () => {
		expect(notificationDestinationRegistry.resolve({ type: 'project_update', projectId: 'p1', taskId: 't1', actionUrl: '/projectManagement/p1?tab=tasks&task=t1' }).route)
			.toEqual({ pathname: '/projectManagement/[id]', params: { id: 'p1', task: 't1' } });
	});

	const TASK_PATH = '/projectManagement/p1?tab=tasks&task=t1';
	const TASK_ROUTE = { pathname: '/projectManagement/[id]', params: { id: 'p1', task: 't1' } };
	const open = (data) => notificationDestinationRegistry.resolve(notificationDestinationRegistry.normalize(data)).route;

	for (const type of ['task_assigned', 'mention', 'project_update', 'project_reminder']) {
		test(`a ${type} push or notice opens the task`, () => {
			expect(open({ type, destinationKind: 'notifications', notificationId: 'n1', path: TASK_PATH })).toEqual(TASK_ROUTE);
			expect(open({ type, projectId: 'p1', taskId: 't1', actionUrl: TASK_PATH, sourceUserId: 'user-1' })).toEqual(TASK_ROUTE);
			expect(open({ type, projectId: 'p1', taskId: 't1' })).toEqual(TASK_ROUTE);
		});
	}

	test('a reminder or daily list without a task opens My work', () => {
		expect(open({ type: 'project_reminder', destinationKind: 'notifications', path: '/projectManagement' })).toBe('/projectManagement');
		expect(open({ type: 'task_assigned', destinationKind: 'notifications', path: '/projectManagement' })).toBe('/projectManagement');
	});

	test('a mention in a post still opens the post', () => {
		expect(open({ type: 'mention', postId: 'post-1' })).toEqual({ pathname: '/post/[id]', params: { id: 'post-1' } });
	});

	test('a Community chat message opens the chat, never the Community or a person', () => {
		const push = {
			type: 'group_message', destinationKind: 'community', communityId: 'community-1', chatId: 'chat-1', sourceUserId: 'user-1', messageId: 'message-1',
			path: '/communities/community-1?tab=chats&chat=chat-1',
		};
		const result = notificationDestinationRegistry.resolve(notificationDestinationRegistry.normalize(push));
		expect(result.route).toBe('/communities/chat/chat-1');
		expect(result.peerId).toBeUndefined();
		expect(open({ ...push, type: '' })).toBe('/communities/chat/chat-1');
		expect(open({ type: 'group_message', path: push.path })).toBe('/communities/chat/chat-1');
		expect(open({ type: 'group_message' })).toBe('/notifications');
		const standalone = '3f2b8c1e-0a4d-4c6e-9b1f-2d7a5e8c9b01';
		expect(open({ type: 'community_accepted', destinationKind: 'community', actionUrl: `/messages?chat=${standalone}` })).toBe(`/communities/chat/${standalone}`);
		expect(open({ type: 'group_message', path: `/messages?chat=${standalone}` })).toBe(`/communities/chat/${standalone}`);
		expect(open({ type: 'group_message', path: '/messages?chat=personUserId' })).toBe('/notifications');
		expect(open({ type: 'group_event', destinationKind: 'community', communityId: 'community-1', chatId: 'chat-1', messageId: 'message-1' }))
			.toStartWith('/communities/chat/chat-1?message=message-1&at=');
		expect(open({ ...push, messageId: 'call_k1', callId: 'k1', isVideoCall: 'true' })).toStartWith('/communities/chat/chat-1?call=k1&at=');
		expect(open({ ...push, callId: 'k1', chatId: '', path: `/messages?chat=${standalone}` })).toStartWith(`/communities/chat/${standalone}?call=k1&at=`);
		expect(open({ type: 'community_accepted', destinationKind: 'community', communityId: 'community-1' }))
			.toEqual({ pathname: '/communities/[id]', params: { id: 'community-1' } });
	});

	test('a message about a market listing opens the chat with that buyer or seller', () => {
		const push = { type: 'business_message', destinationKind: 'notifications', sourceUserId: 'seller-1', path: '/notifications' };
		const open = (data) => notificationDestinationRegistry.resolve(notificationDestinationRegistry.normalize(data)).route;
		expect(open(push)).toBe('/chat/business/seller-1');
		expect(open({ ...push, sourceUserId: '' })).toBe('/notifications');
	});

	test("a notice about a Community's chats without one chat opens them, from the list and from a push", () => {
		const expected = { pathname: '/communities/[id]', params: { id: 'community-1', tab: 'chats' } };
		const link = '/communities/community-1?tab=chats';
		expect(notificationDestinationRegistry.resolve({ type: 'community_join_request', destinationKind: 'community', communityId: 'community-1', actionUrl: link }).route).toEqual(expected);
		expect(notificationDestinationRegistry.resolve({ type: 'community_join_request', destinationKind: 'notifications', notificationId: 'n1', path: link }).route).toEqual(expected);
	});

	test('a tapped push about one group message opens that message, with and without a Community', () => {
		// The data AppNotificationService sends (functions/tests/group-notice-pushes.test.cjs).
		const push = { schemaVersion: '1', type: 'group_event', destinationKind: 'community', notificationId: 'notice-1', chatId: 'chat-1', messageId: 'message-1' };
		const pushes = [
			{ ...push, communityId: 'community-1', sourceUserId: 'user-1', path: '/communities/community-1?tab=chats&chat=chat-1&message=message-1' },
			{ ...push, path: '/messages?chat=chat-1&message=message-1' },
			{ ...push, type: 'group_announcement_reply' },
			{ ...push, type: 'group_later_kind' },
		];
		for (const data of pushes) {
			// A push tapped while the app was closed waits in storage as JSON (NotificationNavigationService).
			const result = notificationDestinationRegistry.resolve(notificationDestinationRegistry.normalize(JSON.parse(JSON.stringify(data))));
			expect(result.route).toStartWith('/communities/chat/chat-1?message=message-1&at=');
			expect(result.notificationId).toBe('notice-1');
			expect(result.peerId).toBeUndefined();
		}
		expect(open({ ...push, messageId: '' })).toBe('/communities/chat/chat-1');
		// A request to join a group opens the group, not the Community's own requests.
		expect(open({ ...push, type: 'community_join_request', communityId: 'community-1', messageId: '' })).toBe('/communities/chat/chat-1');
	});

	test('project invitations focus the selected project', () => {
		expect(
			notificationDestinationRegistry.resolve({
				type: 'project_invite',
				projectId: 'project-1',
			}).route
		).toEqual({
			pathname: '/projectManagement',
			params: { projectId: 'project-1' },
		});
	});

	test('admin and member beta alerts use different destinations', () => {
		expect(
			notificationDestinationRegistry.resolve({
				type: 'beta_management',
				destinationKind: 'admin_testers',
			}).route
		).toBe('/admin/testers');
		expect(
			notificationDestinationRegistry.resolve({
				type: 'beta_management',
				destinationKind: 'notifications',
			}).route
		).toBe('/notifications');
	});

	test('malformed or unsupported data cannot navigate to the app root', () => {
		const normalized = notificationDestinationRegistry.normalize({
			path: '/',
			type: 'unknown',
		});
		expect(notificationDestinationRegistry.resolve(normalized).route).toBe(
			'/notifications'
		);
	});

	test('typed content and legacy internal routes remain navigable', () => {
		const result = notificationDestinationRegistry.resolve({
			type: 'report_action',
			destinationKind: 'content',
			path: '/events/event-1',
		});
		expect(result.route).toBe('/events/event-1');
	});

	test('invalid external legacy paths fall back to Notifications', () => {
		const result = notificationDestinationRegistry.resolve({
			type: 'report_action',
			path: 'https://example.com',
		});
		expect(result.route).toBe('/notifications');
	});
	test('app_update opens the update sheet with the announced versionCode', () => {
		const data = notificationDestinationRegistry.normalize({
			schemaVersion: '1',
			destinationKind: 'app_update',
			type: 'app_update',
			notificationId: 'app_update_5',
			versionCode: '5',
		});
		const result = notificationDestinationRegistry.resolve(data);
		expect(result.behavior).toBe('app_update');
		expect(result.versionCode).toBe(5);
		expect(result.notificationId).toBe('app_update_5');
		expect(result.route).toEqual({ pathname: '/notifications', params: { notificationId: 'app_update_5' } });
	});

	test('app_update without a usable versionCode still opens the sheet', () => {
		for (const versionCode of [undefined, '', 'abc', '-3', '1.5']) {
			const result = notificationDestinationRegistry.resolve({ destinationKind: 'app_update', versionCode });
			expect(result.behavior).toBe('app_update');
			expect(result.versionCode).toBeNull();
		}
	});
});
