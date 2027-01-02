export const NOTIFICATION_TYPES = [
  'friend_request', 'friend_accepted', 'friend_declined', 'follow', 'like', 'comment', 'repost', 'mention',
  'community_invite', 'community_join_request', 'project_invite', 'community_project_link', 'role_change', 'community_report', 'report_action',
  'group_event', 'group_announcement_reply',
  'community_accepted', 'community_rejected', 'community_removed', 'event_cancelled', 'beta_management',
  'child_safety_case', 'support_ticket',
  'task_assigned', 'project_update', 'project_reminder',
  'content_deleted_by_admin', 'content_restored_by_admin', 'appeal_approved', 'appeal_rejected',
  'job_application_update', 'job_interview', 'job_review',
] as const;

export type NotificationType = typeof NOTIFICATION_TYPES[number];

export type PushOnlyNotificationType = 'message' | 'group_message' | 'voice_call' | 'video_call' | 'incoming_call' | 'call_state';

export type NativePushDestinationKind =
  | 'notifications'
  | 'profile'
  | 'post'
  | 'chat'
  | 'call'
  | 'community'
  | 'community_requests'
  | 'community_reports'
  | 'project'
  | 'admin_testers'
  | 'admin_report'
  | 'content'
  | 'lime'
  | 'event'
  | 'marketplace_listing'
  | 'blog'
  | 'course'
  | 'child_safety_case'
  | 'support_ticket'
  | 'app_update';

export type NativePushDataV1 = {
  schemaVersion: '1';
  destinationKind: NativePushDestinationKind;
  type?: string;
  notificationId?: string;
  path?: string;
  senderId?: string;
  sourceUserId?: string;
  sourceUserName?: string;
  postId?: string;
  communityId?: string;
  projectId?: string;
  limeId?: string;
  reelId?: string;
  reportId?: string;
  eventId?: string;
  requestId?: string;
  contentId?: string;
  contentType?: string;
  chatId?: string;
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
  /** app_update: the Android versionCode being announced (a decimal string, like every push field). */
  versionCode?: string;
  imageUrl?: string;
  avatarUrl?: string;
  /** The message inside chatId that the notice is about; for group_message, the new message. */
  messageId?: string;
};

export type NotificationMetadata = {
  sourceId?: string;
  sourceUserId?: string;
  actionUrl?: string;
  postId?: string;
  sourceUserName?: string;
  senderId?: string;
  communityId?: string;
  projectId?: string;
  limeId?: string;
  reelId?: string;
  reportId?: string;
  eventId?: string;
  requestId?: string;
  contentId?: string;
  contentType?: string;
  chatId?: string;
  callId?: string;
  callType?: string;
  destinationKind?: NativePushDestinationKind;
  schemaVersion?: string;
  path?: string;
  sourceProfileImage?: string;
  profileUserId?: string;
  rootCommentId?: string;
  commentId?: string;
  replyId?: string;
  parentReplyId?: string;
  taskId?: string;
  reminderId?: string;
  marketplaceListingId?: string;
  blogId?: string;
  courseId?: string;
  childSafetyReportId?: string;
  childSafetyReviewerView?: string;
  supportTicketId?: string;
  supportStaffView?: string;
  communityAvatar?: string | null;
  communityBanner?: string | null;
  communityTitle?: string;
  communityName?: string;
  contentTitle?: string;
  /** content_deleted_by_admin: moderation reason, optional moderator note and whether the author may appeal. */
  reason?: string;
  moderatorMessage?: string | null;
  canAppeal?: boolean;
  productImage?: string | null;
  productId?: string;
  productTitle?: string;
  productName?: string;
  blogCoverImage?: string | null;
  blogTitle?: string;
  eventImage?: string | null;
  eventTitle?: string;
  courseThumbnail?: string | null;
  courseTitle?: string;
  projectAvatar?: string | null;
  projectName?: string;
  imageUrl?: string | null;
  image?: string | null;
  coverImage?: string | null;
  bannerImageUrl?: string | null;
  thumbnail?: string | null;
  thumbnailUrl?: string | null;
  senderProfileImage?: string | null;
  actorProfileImage?: string | null;
  avatar?: string | null;
  avatarUrl?: string | null;
  photoURL?: string | null;
  profilePic?: string | null;
  actorUserId?: string;
  userId?: string;
  authorId?: string;
};

export type NotificationData = {
  id?: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  createdAt?: { seconds: number; nanoseconds?: number; toDate?: () => Date } | string | number | Date;
  metadata?: NotificationMetadata;
  userDetails?: {
    uid?: string;
    userId?: string;
    profileImage?: string;
    firstName?: string;
    lastName?: string;
    userName?: string;
  };
};

export type NotificationPage = {
  notifications: NotificationData[];
  unreadCount: number;
  readCount?: number;
  totalCount?: number;
  nextCursor: string | null;
  hasMore: boolean;
};
