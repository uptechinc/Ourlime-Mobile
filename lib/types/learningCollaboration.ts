/*
 * Round 3 eLearning collaboration types (each feature behind a server flag, off by default):
 * organizations (ELEARNING_ORGANIZATIONS), verified capstones (ELEARNING_CAPSTONES) and group assignment projects
 * (ELEARNING_GROUP_ASSIGNMENT_PROJECTS). They mirror the views returned by functions/src/LearningOrganizationService.ts,
 * CourseCapstoneService.ts and GroupAssignmentProjectService.ts.
 */

export type LearningOrganizationStatus = 'active' | 'suspended';
export type LearningOrganizationRole = 'org_admin' | 'org_instructor';
export type LearningOrganizationMemberStatus = 'invited' | 'accepted';

export type LearningOrganization = {
  id: string;
  name: string;
  status: LearningOrganizationStatus;
  verified: boolean;
  courseCount: number;
  myRole: LearningOrganizationRole | null;
  myStatus: LearningOrganizationMemberStatus | null;
  createdAt: string | null;
};

export type LearningOrganizationMember = {
  userId: string;
  name: string;
  role: LearningOrganizationRole;
  status: LearningOrganizationMemberStatus;
  invitedAt: string | null;
  acceptedAt: string | null;
};

export type OrganizationCourse = { courseId: string; title: string; ownerName: string; attachedAt: string | null };

export type OrganizationCourseRequest = {
  id: string;
  organizationId: string;
  organizationName: string;
  courseId: string;
  courseTitle: string;
  requestedByName: string;
  status: 'pending' | 'accepted' | 'declined' | 'cancelled';
  createdAt: string | null;
};

export type OrganizationCertificate = {
  certificateId: string;
  code: string;
  courseId: string;
  courseTitle: string;
  learnerName: string;
  status: 'valid' | 'revoked';
  issuedAt: string | null;
};

export type LearningOrganizationList = {
  platformAdmin: boolean;
  organizations: LearningOrganization[];
  courseRequests: OrganizationCourseRequest[];
};

export type LearningOrganizationDetail = {
  organization: LearningOrganization;
  canManage: boolean;
  platformAdmin: boolean;
  courses: OrganizationCourse[];
  members: LearningOrganizationMember[];
  courseRequests: OrganizationCourseRequest[];
};

export type CertificateOrganization = { certificateId: string; organizationId: string; organizationName: string };

export type CapstoneStatus = 'pending' | 'verified' | 'rejected' | 'flagged' | 'revoked';
export type CapstoneFlagReason = 'credit_withdrawn' | 'credit_missing' | 'left_project' | 'project_unavailable' | 'outcome_changed' | '';

export type CourseCapstoneCriterion = { courseId: string; required: boolean; title: string; description: string; updatedAt: string | null };

export type CourseCapstoneSubmission = {
  courseId: string;
  userId: string;
  learnerName: string;
  status: CapstoneStatus;
  snapshot: { projectId: string; outcomeId: string; projectName: string; outcomeSummary: string; outcomeHash: string; creditStatus: 'consented' };
  note: string;
  flagReason: CapstoneFlagReason;
  linkedAt: string | null;
  verifiedAt: string | null;
  flaggedAt: string | null;
  resolvedAt: string | null;
};

export type CourseCapstoneState = {
  criterion: CourseCapstoneCriterion | null;
  canManage: boolean;
  canVerify: boolean;
  submission: CourseCapstoneSubmission | null;
};

export type CapstoneProjectChoice = { projectId: string; outcomeId: string; projectName: string; outcomeSummary: string };

export type AssignmentGroupMember = { userId: string; name: string; inProject: 'owner' | 'accepted' | 'invited' | 'none' };

export type AssignmentGroup = {
  groupId: string;
  courseId: string;
  lessonId: string;
  name: string;
  cohortId: string;
  members: AssignmentGroupMember[];
  projectId: string;
  /** The group had a project that was deleted in eProjects (servers before this field leave it out). */
  projectDeleted?: boolean;
  updatedAt: string | null;
};
