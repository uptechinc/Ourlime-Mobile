/*
 * E-Learning permissions: one layer, decided by action and resource, never by a display role name.
 *
 * The same file lives in three places and must stay identical (functions/tests/learning-permissions.test.cjs compares them):
 *   - shared/learningPermissions.ts                      (website)
 *   - functions/src/web/shared/learningPermissions.ts    (Cloud Functions: the manageLearning callable decides here)
 *   - Ourlime-Mobile/lib/utils/learningPermissions.ts    (app)
 * The server is the authority. The website and the app use it only to decide what to show; every action is checked again
 * by the callable with the facts it reads itself.
 *
 * Contexts (an account can hold several at once, each granting only its own privileges):
 *   platform administrator, verified instructor, course owner (courses.instructor.id), assistant of named cohorts
 *   (courseStaff/{courseId}_{uid}), enrolled learner, the subject of a record, and organization admin / instructor
 *   (learningOrganizationMembers, accepted). A restricted (banned or suspended) or signed-out account is denied everything.
 * Deny by default: an action not listed here, or a context the caller did not supply, is refused.
 */

export const LEARNING_ACTIONS = [
  'course.create',
  'course.publish',
  'course.manage',
  'course.view_staff',
  'cohort.manage',
  'cohort.teach',
  'enrollment.manage',
  'lesson.view',
  'assessment.submit',
  'grade.view_own',
  'grade.review',
  'credential.claim',
  'analytics.view_aggregate',
  'prerequisites.manage',
  'path.create',
  'path.manage',
  'path.view',
  'organization.create',
  'organization.verify',
  'organization.invite_member',
  'organization.remove_member',
  'organization.request_course',
  'organization.attach_own_course',
  'organization.detach_course',
  'organization.view_certificates',
  'platform.review',
] as const;

export type LearningAction = typeof LEARNING_ACTIONS[number];
export type LearningOrganizationRoleName = 'org_admin' | 'org_instructor';
/** The context that allowed an action (for audit lines and explanations). */
export type LearningGrant =
  | 'platform_admin'
  | 'verified_instructor'
  | 'course_owner'
  | 'cohort_assistant'
  | 'enrolled_learner'
  | 'record_subject'
  | 'path_owner'
  | 'org_admin'
  | 'org_member'
  | 'member';

export type LearningActor = {
  /** '' for a signed-out visitor. */
  uid: string;
  platformAdmin: boolean;
  /** instructors/{uid}.isVerified === true. */
  verifiedInstructor: boolean;
  /** Banned or suspended: denied everything. */
  restricted?: boolean;
};

/** Facts about the resource the action touches. Leave out what does not apply; a missing fact never grants anything. */
export type LearningResource = {
  /** courses.instructor.id */
  courseOwnerId?: string;
  /** Cohorts the actor assists in for this course. */
  assistantCohortIds?: readonly string[];
  /** The cohort the action is about ('' or absent: course-wide, managers only). */
  cohortId?: string;
  /** The actor holds an active enrollment in the course. */
  enrolled?: boolean;
  /** The lesson is a free preview. */
  preview?: boolean;
  /** Whose record it is (a grade, a submission, a certificate). */
  subjectUserId?: string;
  /** The owner of a learning path. */
  pathOwnerId?: string;
  /** The path is published in the catalog. */
  pathPublished?: boolean;
  /** The actor's own membership in the organization. */
  organizationRole?: LearningOrganizationRoleName | null;
  organizationAccepted?: boolean;
  /** For invitations and removals: the role being given or removed, and whose. */
  targetRole?: LearningOrganizationRoleName;
  targetUserId?: string;
};

export type LearningDecision = { allowed: true; grant: LearningGrant } | { allowed: false; reason: string };

const allow = (grant: LearningGrant): LearningDecision => ({ allowed: true, grant });
const deny = (reason: string): LearningDecision => ({ allowed: false, reason });

const ownsCourse = (actor: LearningActor, resource: LearningResource): boolean =>
  Boolean(actor.uid) && Boolean(resource.courseOwnerId) && resource.courseOwnerId === actor.uid;
const assistsAnyCohort = (resource: LearningResource): boolean =>
  (resource.assistantCohortIds ?? []).some((cohortId) => cohortId.length > 0);
const assistsCohort = (resource: LearningResource): boolean => {
  const cohortId = resource.cohortId ?? '';
  return cohortId !== '' && (resource.assistantCohortIds ?? []).includes(cohortId);
};
const acceptedOrgAdmin = (resource: LearningResource): boolean => resource.organizationAccepted === true && resource.organizationRole === 'org_admin';

/** The course owner or an administrator: the course-level manager. */
function manager(actor: LearningActor, resource: LearningResource, reason: string): LearningDecision {
  if (actor.platformAdmin) return allow('platform_admin');
  if (ownsCourse(actor, resource)) return allow('course_owner');
  return deny(reason);
}

/** Managers, or an assistant of the cohort in question. */
function cohortStaff(actor: LearningActor, resource: LearningResource, reason: string): LearningDecision {
  const managed = manager(actor, resource, reason);
  if (managed.allowed) return managed;
  return assistsCohort(resource) ? allow('cohort_assistant') : deny(reason);
}

/** Decides one action. Pure: the caller reads the facts (on the server, from records the caller cannot forge). */
export function decideLearningAction(action: LearningAction, actor: LearningActor, resource: LearningResource = {}): LearningDecision {
  if (!actor.uid) return deny('Sign in to continue.');
  if (actor.restricted === true) return deny('This account is restricted.');
  switch (action) {
    case 'course.create':
      return allow('member');
    case 'course.publish':
      // Publishing straight to the catalog; everyone else's course goes to the review queue.
      if (actor.platformAdmin) return allow('platform_admin');
      return actor.verifiedInstructor ? allow('verified_instructor') : deny('An administrator must verify your instructor profile before you publish.');
    case 'course.manage':
    case 'cohort.manage':
    case 'enrollment.manage':
    case 'analytics.view_aggregate':
    case 'prerequisites.manage':
      return manager(actor, resource, 'Only the course instructor can do this.');
    case 'course.view_staff': {
      const managed = manager(actor, resource, 'Only course staff can do this.');
      if (managed.allowed) return managed;
      return assistsAnyCohort(resource) ? allow('cohort_assistant') : managed;
    }
    case 'cohort.teach':
    case 'grade.review':
      return cohortStaff(actor, resource, 'Only the course instructor or an assistant of this class can do this.');
    case 'lesson.view': {
      if (resource.preview === true) return allow('member');
      if (resource.enrolled === true) return allow('enrolled_learner');
      const staff = decideLearningAction('course.view_staff', actor, resource);
      return staff.allowed ? staff : deny('Enroll in the course to open this lesson.');
    }
    case 'assessment.submit':
    case 'credential.claim':
      return resource.enrolled === true ? allow('enrolled_learner') : deny('Only enrolled learners can do this.');
    case 'grade.view_own':
      if (resource.subjectUserId && resource.subjectUserId === actor.uid) return allow('record_subject');
      return cohortStaff(actor, resource, 'Learners see only their own grades.');
    case 'path.create':
      if (actor.platformAdmin) return allow('platform_admin');
      return actor.verifiedInstructor ? allow('verified_instructor') : deny('Only verified instructors and administrators can create learning paths.');
    case 'path.manage':
      if (actor.platformAdmin) return allow('platform_admin');
      return resource.pathOwnerId && resource.pathOwnerId === actor.uid ? allow('path_owner') : deny('Only the path\'s author or an administrator can change it.');
    case 'path.view': {
      if (resource.pathPublished === true) return allow('member');
      const managed = decideLearningAction('path.manage', actor, resource);
      return managed.allowed ? managed : deny('Learning path not found.');
    }
    case 'organization.create':
      return actor.platformAdmin ? allow('platform_admin') : deny('Only Ourlime administrators create organizations.');
    case 'organization.verify':
      return actor.platformAdmin ? allow('platform_admin') : deny('Only Ourlime administrators verify or suspend organizations.');
    case 'organization.invite_member':
      // Administrators invite both roles; an accepted org admin invites instructors only.
      if (actor.platformAdmin) return allow('platform_admin');
      return acceptedOrgAdmin(resource) && resource.targetRole === 'org_instructor' ? allow('org_admin') : deny('Only an administrator, or an org admin inviting an instructor, can invite members.');
    case 'organization.remove_member':
      // Everyone may leave; an accepted org admin removes instructors; administrators remove anyone.
      if (actor.platformAdmin) return allow('platform_admin');
      if (resource.targetUserId && resource.targetUserId === actor.uid) return allow('record_subject');
      return acceptedOrgAdmin(resource) && resource.targetRole === 'org_instructor' ? allow('org_admin') : deny('You cannot remove this member.');
    case 'organization.request_course':
    case 'organization.view_certificates':
      if (actor.platformAdmin) return allow('platform_admin');
      return acceptedOrgAdmin(resource) ? allow('org_admin') : deny(action === 'organization.request_course'
        ? 'Only the course owner or an org admin can offer a course under this organization.'
        : 'Only org admins see the organization\'s certificates.');
    case 'organization.attach_own_course':
      return ownsCourse(actor, resource) && resource.organizationAccepted === true ? allow('org_member') : deny('Only the course owner, as a member of the organization, can attach it.');
    case 'organization.detach_course':
      if (ownsCourse(actor, resource)) return allow('course_owner');
      if (actor.platformAdmin) return allow('platform_admin');
      return acceptedOrgAdmin(resource) ? allow('org_admin') : deny('Only the course owner, an org admin or an administrator can detach this course.');
    case 'platform.review':
      return actor.platformAdmin ? allow('platform_admin') : deny('Only Ourlime administrators can do this.');
    default:
      return deny('This action is not allowed.');
  }
}

export function canLearning(action: LearningAction, actor: LearningActor, resource: LearningResource = {}): boolean {
  return decideLearningAction(action, actor, resource).allowed;
}

/** The refusal message for a denied action ('' when it is allowed). */
export function learningDenialReason(action: LearningAction, actor: LearningActor, resource: LearningResource = {}): string {
  const decision = decideLearningAction(action, actor, resource);
  return decision.allowed ? '' : decision.reason;
}

/** The administrator rule every client and the server share: isAdmin, or role / accountType 'admin'. */
export function isLearningAdministratorRecord(profile: { [field: string]: unknown } | null | undefined): boolean {
  return profile?.isAdmin === true || profile?.role === 'admin' || profile?.accountType === 'admin';
}
