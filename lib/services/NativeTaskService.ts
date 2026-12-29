import { db } from '@/lib/firebaseConfig';
import { doc, getDoc } from 'firebase/firestore';
import { nativeSessionService } from './NativeSessionService';
import { pageAccessService } from './PageAccessService';
import { durableWorkService } from './DurableWorkService';
import { contentDraftService } from './ContentDraftService';
import { reliabilityDecoder as decode } from './ReliabilityDecoderService';
import type { FileAttachment, FullTaskInput, SubTaskUpdate, TaskFieldUpdate } from '@/lib/types/project';
/** Every action functions/src/TaskMutationService.ts accepts (the same ones the website's /api/projects/tasks sends). */
export type TaskOperation = { action: 'update'; payload: TaskFieldUpdate }
  | { action: 'create'; payload: { fields: FullTaskInput; subTasks: { title: string }[]; attachments: FileAttachment[] } }
  | { action: 'delete' | 'archive' | 'restore'; payload: { reason?: never } } | { action: 'add_subtask'; payload: { title: string; assignee?: string; dueDate?: string | null } }
  | { action: 'update_subtask'; payload: SubTaskUpdate & { subtaskId: string } } | { action: 'delete_subtask'; payload: { subtaskId: string } }
  | { action: 'toggle_subtask'; payload: { subtaskId: string; completed?: boolean } }
  | { action: 'comment'; payload: { content: string; mentions?: string[] } } | { action: 'time'; payload: { duration: number; description: string } }
  | { action: 'edit_comment'; payload: { commentId: string; content: string } } | { action: 'delete_comment'; payload: { commentId: string } }
  | { action: 'add_attachment'; payload: FileAttachment } | { action: 'delete_attachment'; payload: { attachmentId: string } };
// The server answered and nothing was saved. Any other failure (a timeout, no connection) may have been saved.
const DEFINITE_REFUSALS = ['aborted', 'invalid-argument', 'permission-denied', 'not-found', 'failed-precondition', 'resource-exhausted', 'unauthenticated'];
const errorCode = (error: unknown): string => (error && typeof error === 'object' && 'code' in error ? String(error.code).replace('functions/', '') : '');
export class NativeTaskService {
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly inFlight = new Map<string, Promise<number>>();
  /** Saves one change and returns the task's new version (0 when the answer did not carry one). */
  public async mutate(ownerId: string, projectId: string, taskId: string, operation: TaskOperation, expectedVersion?: number): Promise<number> {
    const scope = JSON.stringify([ownerId, projectId, taskId]);
    const identity = JSON.stringify([scope, operation, expectedVersion]);
    const existing = this.inFlight.get(identity);
    if (existing) return existing;
    const previous = this.queues.get(scope) ?? Promise.resolve();
    const pending = previous.catch(() => {}).then(() => this.save(ownerId, projectId, taskId, operation, expectedVersion));
    this.queues.set(scope, pending);
    this.inFlight.set(identity, pending);
    try { return await pending; } finally {
      if (this.queues.get(scope) === pending) this.queues.delete(scope);
      if (this.inFlight.get(identity) === pending) this.inFlight.delete(identity);
    }
  }
  private async save(ownerId: string, projectId: string, taskId: string, operation: TaskOperation, expectedVersion?: number): Promise<number> {
    try {
      return await this.execute(ownerId, projectId, taskId, operation, expectedVersion);
    } catch (error: unknown) {
      // Someone else changed the task between reading its version and saving. This change does not depend on what the
      // screen showed (no expectedVersion), and nothing was saved, so it is sent once more on the current version.
      if (expectedVersion !== undefined || operation.action === 'create' || errorCode(error) !== 'aborted') throw error;
      return await this.execute(ownerId, projectId, taskId, operation, expectedVersion);
    }
  }
  private async execute(ownerId: string, projectId: string, taskId: string, operation: TaskOperation, expectedVersion?: number): Promise<number> {
    pageAccessService.assertMutation('/projectManagement');
    await nativeSessionService.ensure(ownerId);
    const key = JSON.stringify(['task', projectId, taskId, operation, ...(expectedVersion === undefined ? [] : [expectedVersion])]);
    const stored = await durableWorkService.read(ownerId, 'mutation', key, (value) => { const record = decode.object(value); return { id: decode.string(record.id), version: decode.integer(record.version) }; });
    const task = stored || operation.action === 'create' || expectedVersion !== undefined ? null : await getDoc(doc(db, 'projects', projectId, 'tasks', taskId));
    const mutation = stored?.value ?? { id: await contentDraftService.newId(), version: expectedVersion ?? decode.integer(task?.data()?.version ?? 0) };
    const revision = stored?.revision ?? await durableWorkService.write(ownerId, 'mutation', key, mutation, 0);
    const { getFunctions, httpsCallable } = await import('@react-native-firebase/functions');
    let version = 0;
    try {
      nativeSessionService.assertOwner(ownerId);
      pageAccessService.assertMutation('/projectManagement');
      const { data } = await httpsCallable(getFunctions(), 'mutateProjectTask')({ ...operation, projectId, taskId, operationId: mutation.id, version: mutation.version });
      if (data && typeof data === 'object' && 'version' in data && typeof data.version === 'number') version = data.version;
    } catch (error: unknown) {
      // Keep the operation ID after an unclear failure so a retry is applied once; drop it after a refusal.
      if (DEFINITE_REFUSALS.includes(errorCode(error))) {
        await durableWorkService.remove(ownerId, 'mutation', key, revision);
      }
      throw error;
    }
    await durableWorkService.remove(ownerId, 'mutation', key, revision);
    nativeSessionService.assertOwner(ownerId);
    return version;
  }
}
export const nativeTaskService = new NativeTaskService();
