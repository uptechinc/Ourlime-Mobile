import { auth } from '@/lib/firebaseConfig';
import { contentDraftService } from './ContentDraftService';
import { nativeSessionService } from './NativeSessionService';
import { pageAccessService } from './PageAccessService';
import { projectOperationsService } from './ProjectOperationsService';
import { reliabilityDecoder } from './ReliabilityDecoderService';
import {
  decodeProjectMeetingList, type ProjectMeetingConvertResult, type ProjectMeetingFieldsInput, type ProjectMeetingListResult,
} from '@/lib/types/projectMeetings';

type Source = { [key: string]: unknown };
type MeetingRequest = { action: string; projectId: string; [key: string]: unknown };

/**
 * Meeting records for the app, through the mutateProjectMembership callable (website: POST /api/projects/operations,
 * the same server code in functions/src/ProjectMeetingService.ts). The list answers { enabled: false } while the
 * server flag EPROJECTS_MEETINGS is off, and the project screen then shows nothing. Each intended change keeps one
 * operation ID until the server answers definitely, so a retry after a lost response is applied once.
 */
export class ProjectMeetingService {
  private static instance: ProjectMeetingService;
  private readonly operations = new Map<string, string>();
  private constructor() {}
  public static getInstance(): ProjectMeetingService { return this.instance ??= new ProjectMeetingService(); }

  public async list(projectId: string, cursor: string | null = null): Promise<ProjectMeetingListResult> {
    return decodeProjectMeetingList(await this.call({ action: 'meeting_list', projectId, ...(cursor ? { cursor } : {}) }, 'read'));
  }

  public async create(projectId: string, fields: ProjectMeetingFieldsInput): Promise<string> {
    const meetingId = await contentDraftService.newId();
    await this.send(['meeting_create', projectId, meetingId], { action: 'meeting_create', projectId, meetingId, fields });
    return meetingId;
  }

  public async update(projectId: string, meetingId: string, expectedRevision: number, fields: ProjectMeetingFieldsInput): Promise<void> {
    await this.send(['meeting_update', projectId, meetingId, expectedRevision, fields], { action: 'meeting_update', projectId, meetingId, expectedRevision, fields });
  }

  public async remove(projectId: string, meetingId: string, expectedRevision: number): Promise<void> {
    await this.send(['meeting_delete', projectId, meetingId, expectedRevision], { action: 'meeting_delete', projectId, meetingId, expectedRevision });
  }

  public async convert(projectId: string, meetingId: string, actionItemId: string): Promise<ProjectMeetingConvertResult> {
    const result = await this.send(['meeting_action_convert', projectId, meetingId, actionItemId], { action: 'meeting_action_convert', projectId, meetingId, actionItemId });
    return { meetingId, actionItemId, taskId: typeof result.taskId === 'string' ? result.taskId : '', revision: typeof result.revision === 'number' ? result.revision : 0 };
  }

  /** Someone else changed the meeting first (the server checks the revision). */
  public isConflict(error: unknown): boolean {
    const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code).replace(/^functions\//, '') : '';
    return code === 'aborted';
  }

  private async send(identityParts: unknown[], request: MeetingRequest): Promise<Source> {
    const identity = JSON.stringify([this.requireUserId(), ...identityParts]);
    const operationId = this.operations.get(identity) ?? await contentDraftService.newId();
    this.operations.set(identity, operationId);
    try {
      const result = await this.call({ ...request, operationId }, 'change');
      this.operations.delete(identity);
      return result;
    } catch (error: unknown) {
      if (projectOperationsService.isDefiniteRefusal(error)) this.operations.delete(identity);
      throw error;
    }
  }

  private async call(request: MeetingRequest, kind: 'read' | 'change'): Promise<Source> {
    const userId = this.requireUserId();
    if (kind === 'change') pageAccessService.assertMutation('/projectManagement');
    await nativeSessionService.ensure(userId);
    const { getFunctions, httpsCallable } = await import('@react-native-firebase/functions');
    const result = await httpsCallable(getFunctions(), 'mutateProjectMembership')(request);
    nativeSessionService.assertOwner(userId);
    return reliabilityDecoder.object(result.data) as Source;
  }

  private requireUserId(): string {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('You must be signed in to use projects.');
    return userId;
  }
}

export const projectMeetingService = ProjectMeetingService.getInstance();
