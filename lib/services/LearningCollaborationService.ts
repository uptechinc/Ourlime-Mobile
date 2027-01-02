import { getFunctions, httpsCallable } from 'firebase/functions';
import { doc, getDoc } from 'firebase/firestore';
import { app, db } from '@/lib/firebaseConfig';
import { decodeAssignmentGroup, decodeAssignmentGroups } from '@/lib/services/LearningOwnerToolRules';
import type {
  AssignmentGroup,
  CapstoneProjectChoice,
  CertificateOrganization,
  CourseCapstoneCriterion,
  CourseCapstoneState,
  CourseCapstoneSubmission,
  LearningOrganizationDetail,
  LearningOrganizationList,
  LearningOrganizationRole,
  LearningOrganization,
  LearningOrganizationStatus,
  OrganizationCertificate,
} from '@/lib/types/learningCollaboration';

type Request = { action: string; [key: string]: unknown };

/**
 * Round 3 eLearning collaboration for the app (each feature behind a server flag that is off by default; check
 * useLearningFeatures() first): organizations, verified capstones and group assignment projects. Every call goes
 * through the manageLearning callable; the server decides who may do what. The course owner (or an administrator) also
 * sets the capstone criterion and makes assignment groups here. Administrators manage organizations through the same callable.
 */
class LearningCollaborationService {
  private static instance: LearningCollaborationService;

  public static getInstance(): LearningCollaborationService {
    return this.instance ??= new LearningCollaborationService();
  }

  private async call<Result>(request: Request): Promise<Result> {
    const result = await httpsCallable<Request, Result>(getFunctions(app), 'manageLearning')(request);
    return result.data;
  }

  // ── Organizations ──

  public listOrganizations(): Promise<LearningOrganizationList> {
    return this.call<LearningOrganizationList>({ action: 'learning_organizations' });
  }

  public async createOrganization(organizationId: string, name: string): Promise<LearningOrganization> {
    return (await this.call<{ organization: LearningOrganization }>({ action: 'create_learning_organization', organizationId, name })).organization;
  }

  public async setOrganizationStatus(organizationId: string, change: { verified?: boolean; status?: LearningOrganizationStatus }, reason: string): Promise<LearningOrganization> {
    return (await this.call<{ organization: LearningOrganization }>({ action: 'set_learning_organization_status', organizationId, ...change, reason })).organization;
  }

  public getOrganization(organizationId: string): Promise<LearningOrganizationDetail> {
    return this.call<LearningOrganizationDetail>({ action: 'learning_organization', organizationId });
  }

  public async respondInvitation(organizationId: string, accept: boolean): Promise<void> {
    await this.call({ action: 'respond_organization_invitation', organizationId, accept });
  }

  public async inviteMember(organizationId: string, userName: string, role: LearningOrganizationRole): Promise<void> {
    await this.call({ action: 'invite_organization_member', organizationId, userName, role });
  }

  public async removeMember(organizationId: string, userId: string): Promise<void> {
    await this.call({ action: 'remove_organization_member', organizationId, userId });
  }

  public attachCourse(organizationId: string, courseId: string): Promise<{ attached: boolean; requestId: string | null }> {
    return this.call<{ attached: boolean; requestId: string | null }>({ action: 'attach_course_to_organization', organizationId, courseId });
  }

  public async respondCourseRequest(organizationId: string, courseId: string, accept: boolean): Promise<void> {
    await this.call({ action: 'respond_organization_course_request', organizationId, courseId, accept });
  }

  public async detachCourse(courseId: string): Promise<void> {
    await this.call({ action: 'detach_course_from_organization', courseId, reason: '' });
  }

  /** The certificates of an organization's courses, or of one course of it. */
  public async organizationCertificates(organizationId: string, courseId = ''): Promise<{ certificates: OrganizationCertificate[]; truncated: boolean }> {
    const result = await this.call<{ certificates?: OrganizationCertificate[]; truncated?: boolean }>({ action: 'organization_certificates', organizationId, ...(courseId ? { courseId } : {}) });
    return { certificates: result.certificates ?? [], truncated: result.truncated === true };
  }

  public async myCertificateOrganizations(): Promise<CertificateOrganization[]> {
    return (await this.call<{ certificates?: CertificateOrganization[] }>({ action: 'my_certificate_organizations' })).certificates ?? [];
  }

  /** The organization the public check names, only while it is verified (null otherwise). */
  public async publicCertificateOrganization(code: string): Promise<string | null> {
    const snapshot = await getDoc(doc(db, 'certificateVerifications', code));
    const name = snapshot.get('organizationName');
    return snapshot.exists() && snapshot.get('organizationVerified') === true && typeof name === 'string' && name.trim() ? name.trim() : null;
  }

  // ── Capstones ──

  public getCapstone(courseId: string): Promise<CourseCapstoneState> {
    return this.call<CourseCapstoneState>({ action: 'course_capstone', courseId });
  }

  /** Owner or administrator: require (or stop requiring) a verified capstone. Issued certificates are unchanged. */
  public async setCapstone(courseId: string, criterion: { required: boolean; title: string; description: string }): Promise<CourseCapstoneCriterion | null> {
    return (await this.call<{ criterion?: CourseCapstoneCriterion | null }>({ action: 'set_course_capstone', courseId, ...criterion })).criterion ?? null;
  }

  public async capstoneChoices(courseId: string): Promise<CapstoneProjectChoice[]> {
    return (await this.call<{ choices?: CapstoneProjectChoice[] }>({ action: 'capstone_project_choices', courseId })).choices ?? [];
  }

  public async linkCapstone(courseId: string, projectId: string): Promise<CourseCapstoneSubmission> {
    return (await this.call<{ submission: CourseCapstoneSubmission }>({ action: 'link_capstone_project', courseId, projectId })).submission;
  }

  public async capstoneSubmissions(courseId: string): Promise<CourseCapstoneSubmission[]> {
    return (await this.call<{ submissions?: CourseCapstoneSubmission[] }>({ action: 'course_capstone_submissions', courseId })).submissions ?? [];
  }

  public async reviewCapstone(courseId: string, userId: string, decision: 'verify' | 'reject', note: string): Promise<void> {
    await this.call({ action: 'review_capstone', courseId, userId, decision, note });
  }

  public async resolveCapstoneFlag(courseId: string, userId: string, outcome: 'keep' | 'revoke', note: string): Promise<void> {
    await this.call({ action: 'resolve_capstone_flag', courseId, userId, outcome, note });
  }

  // ── Group assignment projects ──

  /** Owner or administrator: the assignment's groups (at most 50). Anyone else is refused with permission-denied. */
  public async assignmentGroups(courseId: string, lessonId: string): Promise<AssignmentGroup[]> {
    return decodeAssignmentGroups((await this.call<{ groups?: unknown }>({ action: 'assignment_groups', courseId, lessonId })).groups);
  }

  /** Owner or administrator: creates or changes one group (2 to 8 enrolled learners of one class). */
  public async saveAssignmentGroup(courseId: string, lessonId: string, group: { groupId: string; name: string; memberIds: string[] }): Promise<AssignmentGroup | null> {
    return decodeAssignmentGroup((await this.call<{ group?: unknown }>({ action: 'save_assignment_group', courseId, lessonId, ...group })).group);
  }

  /** Owner or administrator: removes a group that has no project yet, or whose project was deleted in eProjects. */
  public async removeAssignmentGroup(courseId: string, lessonId: string, groupId: string): Promise<void> {
    await this.call({ action: 'remove_assignment_group', courseId, lessonId, groupId });
  }

  public async myAssignmentGroup(courseId: string, lessonId: string): Promise<AssignmentGroup | null> {
    return decodeAssignmentGroup((await this.call<{ group?: unknown }>({ action: 'my_assignment_group', courseId, lessonId })).group);
  }

  public createGroupProject(courseId: string, lessonId: string, groupId: string, includeStarterTasks: boolean): Promise<{ projectId: string; created: boolean }> {
    return this.call<{ projectId: string; created: boolean }>({ action: 'create_group_assignment_project', courseId, lessonId, groupId, includeStarterTasks });
  }
}

export const learningCollaborationService = LearningCollaborationService.getInstance();

export function capstoneStatusLabel(status: CourseCapstoneSubmission['status']): string {
  if (status === 'verified') return 'Verified';
  if (status === 'rejected') return 'Not accepted';
  if (status === 'flagged') return 'Flagged for review';
  if (status === 'revoked') return 'Revoked';
  return 'Waiting for the instructor';
}

export function capstoneFlagLabel(reason: CourseCapstoneSubmission['flagReason']): string {
  if (reason === 'credit_withdrawn') return 'The learner withdrew their consent to be credited.';
  if (reason === 'credit_missing') return 'The learner is no longer credited on the outcome.';
  if (reason === 'left_project') return 'The learner left the project.';
  if (reason === 'project_unavailable') return 'The project or its outcome is no longer available.';
  if (reason === 'outcome_changed') return 'The outcome changed after it was verified.';
  return '';
}
