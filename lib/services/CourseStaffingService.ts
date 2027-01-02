import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth } from '@/lib/firebaseConfig';
import { nativeSessionService } from './NativeSessionService';
import type {
  CommunityLinkingMode,
  CommunityLinkRequestView,
  CourseStaffingOverview,
  CourseStaffInvitationView,
  CourseTransferView,
  MyTeachingInvitations,
} from '@/lib/types/courseStaffing';

type Request = { action: string } & { [field: string]: unknown };

/** A pasted course link (…/eLearning/courses/{id}) or a bare course ID; '' when it is neither. */
export function readCourseReference(value: string): string {
  const trimmed = value.trim();
  const match = /\/courses\/([A-Za-z0-9_-]+)/.exec(trimmed);
  const id = match ? match[1] : trimmed;
  return /^[A-Za-z0-9_-]{1,150}$/.test(id) ? id : '';
}

/** A username as typed ("@name" or "name"). */
export function cleanUserName(value: string): string {
  return value.trim().replace(/^@+/, '');
}

/**
 * Course staff through manageLearning (the server checks every action; the records are server-only):
 *  - invited class assistants: the instructor invites by username to named classes, the member accepts or declines;
 *  - handing a course to another verified instructor, who accepts or declines;
 *  - whether Communities may link the course, and answering their requests.
 */
export class CourseStaffingService {
  private static instance: CourseStaffingService;

  private constructor() {}

  public static getInstance(): CourseStaffingService {
    return this.instance ??= new CourseStaffingService();
  }

  public getOverview(courseId: string): Promise<CourseStaffingOverview> {
    return this.call<CourseStaffingOverview>({ action: 'course_staffing_overview', courseId });
  }

  public async invite(courseId: string, userName: string, cohortIds: string[]): Promise<CourseStaffInvitationView> {
    return (await this.call<{ invitation: CourseStaffInvitationView }>({ action: 'invite_course_staff', courseId, userName: cleanUserName(userName), cohortIds })).invitation;
  }

  public async revoke(courseId: string, inviteeId: string): Promise<CourseStaffInvitationView> {
    return (await this.call<{ invitation: CourseStaffInvitationView }>({ action: 'revoke_course_staff_invitation', courseId, inviteeId })).invitation;
  }

  public getMine(): Promise<MyTeachingInvitations> {
    return this.call<MyTeachingInvitations>({ action: 'my_teaching_invitations' });
  }

  public async respondToInvitation(courseId: string, accept: boolean): Promise<CourseStaffInvitationView> {
    return (await this.call<{ invitation: CourseStaffInvitationView }>({ action: 'respond_course_staff_invitation', courseId, accept })).invitation;
  }

  public async proposeTransfer(courseId: string, userName: string, keepAsAssistant: boolean): Promise<CourseTransferView> {
    return (await this.call<{ transfer: CourseTransferView }>({ action: 'propose_course_transfer', courseId, userName: cleanUserName(userName), keepAsAssistant })).transfer;
  }

  public async cancelTransfer(courseId: string): Promise<CourseTransferView> {
    return (await this.call<{ transfer: CourseTransferView }>({ action: 'cancel_course_transfer', courseId })).transfer;
  }

  public async respondToTransfer(courseId: string, accept: boolean): Promise<CourseTransferView> {
    return (await this.call<{ transfer: CourseTransferView }>({ action: 'respond_course_transfer', courseId, accept })).transfer;
  }

  /** Administrators only: gives a course to another verified instructor at once; the reason is kept in the audit log. */
  public async adminTransfer(courseId: string, userName: string, keepAsAssistant: boolean, reason: string): Promise<CourseTransferView> {
    return (await this.call<{ transfer: CourseTransferView }>({ action: 'admin_transfer_course', courseId, userName: cleanUserName(userName), keepAsAssistant, reason: reason.trim() })).transfer;
  }

  public async setCommunityLinking(courseId: string, mode: CommunityLinkingMode): Promise<CommunityLinkingMode> {
    return (await this.call<{ communityLinking: CommunityLinkingMode }>({ action: 'set_community_linking', courseId, mode })).communityLinking;
  }

  public async decideCommunityLink(requestId: string, approve: boolean): Promise<CommunityLinkRequestView> {
    return (await this.call<{ request: CommunityLinkRequestView }>({ action: 'decide_community_link', requestId, approve })).request;
  }

  private async call<TResult>(request: Request): Promise<TResult> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Sign in to continue.');
    await nativeSessionService.ensure(userId);
    const result = await httpsCallable<Request, TResult>(getFunctions(app), 'manageLearning')(request);
    // The account must not have changed while the call was running.
    nativeSessionService.assertOwner(userId);
    return result.data;
  }
}

export const courseStaffingService = CourseStaffingService.getInstance();
