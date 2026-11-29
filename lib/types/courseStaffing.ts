/*
 * Course staffing contracts (E-Learning): invited class assistants, course ownership transfer and the instructor's
 * consent for Communities to link a course. Kept identical in shared/types (website), functions/src/web/shared/types
 * (Cloud Functions) and Ourlime-Mobile/lib/types (app). Every record is server-only; clients go through manageLearning.
 */

export type CourseStaffInvitationStatus = 'pending' | 'accepted' | 'declined' | 'revoked' | 'expired';
export type CourseStaffInvitationView = {
  id: string;
  courseId: string;
  courseTitle: string;
  inviteeId: string;
  inviteeName: string;
  invitedById: string;
  invitedByName: string;
  cohortIds: string[];
  cohortNames: string[];
  status: CourseStaffInvitationStatus;
  createdAt: string | null;
  expiresAt: string | null;
  respondedAt: string | null;
};

export type CourseTransferStatus = 'pending' | 'accepted' | 'declined' | 'cancelled' | 'expired';
export type CourseTransferView = {
  courseId: string;
  courseTitle: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  keepPreviousAsAssistant: boolean;
  status: CourseTransferStatus;
  adminInitiated: boolean;
  createdAt: string | null;
  expiresAt: string | null;
  respondedAt: string | null;
};

/** open: any Community owner or admin may link the published public course; approval: they ask first; closed: only the instructor. */
export type CommunityLinkingMode = 'open' | 'approval' | 'closed';
export const COMMUNITY_LINKING_MODES: readonly CommunityLinkingMode[] = ['open', 'approval', 'closed'];

export type CommunityLinkRequestStatus = 'pending' | 'approved' | 'declined' | 'expired';
export type CommunityLinkRequestView = {
  id: string;
  courseId: string;
  courseTitle: string;
  communityId: string;
  communityName: string;
  requestedByName: string;
  status: CommunityLinkRequestStatus;
  createdAt: string | null;
};

export type CourseStaffingOverview = {
  courseId: string;
  communityLinking: CommunityLinkingMode;
  invitations: CourseStaffInvitationView[];
  transfer: CourseTransferView | null;
  communityRequests: CommunityLinkRequestView[];
};

export type MyTeachingInvitations = {
  invitations: CourseStaffInvitationView[];
  transfers: CourseTransferView[];
};

export const STAFF_INVITATION_DAYS = 14;
export const COURSE_TRANSFER_DAYS = 14;
