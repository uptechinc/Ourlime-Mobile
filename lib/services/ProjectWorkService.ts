import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth } from '@/lib/firebaseConfig';
import { PROJECT_WORK_LIMITS } from '@/lib/types/projectWork';
import type {
  BulkTaskPatch, BulkTaskResult, InviteOutcome, MyWork, ProjectAlertSettings, ProjectInviteLink, ProjectReminder, ProjectStatus, ProjectWorkAction, ProjectWorkInput, ProjectWorkResult,
} from '@/lib/types/projectWork';
import { contentDraftService } from './ContentDraftService';
import { nativeSessionService } from './NativeSessionService';
import { pageAccessService } from './PageAccessService';

type InviteRole = Extract<ProjectWorkInput, { action: 'invite_many' }>['role'];
type TaskVersion = { taskId: string; version: number };
export type ReminderInput = Omit<Extract<ProjectWorkInput, { action: 'reminder_save' }>, 'action' | 'id'> & { id?: string };

const READ_ACTIONS: readonly ProjectWorkAction[] = ['my_work', 'invite_link_get', 'invite_link_preview', 'reminder_list', 'alerts_get'];
const TIMEOUT_MS = 30_000;
const UNREACHABLE = ['unavailable', 'deadline-exceeded', 'internal', 'unknown', 'cancelled'];
/** Alerts and repeating reminders are worked out in the phone's own zone. */
export const deviceTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const codeOf = (error: unknown): string => (error && typeof error === 'object' && 'code' in error ? String(error.code).replace('functions/', '') : '');

/** Words to show for a failed project request: the server's own message when it refused, else that it was not reached. */
export function projectWorkErrorMessage(error: unknown, fallback = 'That did not work. Try again.'): string {
  if (UNREACHABLE.includes(codeOf(error))) return 'Ourlime could not be reached. Check your connection and try again.';
  // Only the code itself ("not-found"): the call itself failed, such as on a server without this function.
  return error instanceof Error && error.message && error.message !== codeOf(error) ? error.message : fallback;
}

/** True when the server may have saved the change although no answer arrived. */
export const isUnclearFailure = (error: unknown): boolean => {
  const code = codeOf(error);
  return !code || UNREACHABLE.includes(code);
};

/** Everything in the shared projectWork contract (Cloud Function manageProjectWork). */
export class ProjectWorkService {
  // One ID per intended change, kept until the server answers definitely, so a retry is applied once.
  private readonly operations = new Map<string, string>();

  public async run<TInput extends ProjectWorkInput>(input: TInput): Promise<ProjectWorkResult[TInput['action']]> {
    const uid = auth.currentUser?.uid;
    if (!uid) throw new Error('Sign in to use projects.');
    if (!READ_ACTIONS.includes(input.action)) pageAccessService.assertMutation('/projectManagement');
    const { data } = await httpsCallable<TInput & { timeZone?: string }, ProjectWorkResult[TInput['action']]>(getFunctions(app, 'us-central1'), 'manageProjectWork', { timeout: TIMEOUT_MS })({ ...input, timeZone: deviceTimeZone() });
    nativeSessionService.assertOwner(uid);
    return data;
  }

  public myWork(): Promise<MyWork> { return this.run({ action: 'my_work' }); }

  /** Changes many tasks at once, 50 per request. Each task succeeds or fails on its own. */
  public async bulkUpdate(projectId: string, tasks: readonly TaskVersion[], patch: BulkTaskPatch): Promise<BulkTaskResult[]> {
    return await this.inBatches(tasks, async (batch) => await this.once(['bulk_update', projectId, batch, patch],
      async (operationId) => (await this.run({ action: 'bulk_update', projectId, operationId, tasks: batch, patch })).results));
  }

  public async bulkArchive(projectId: string, tasks: readonly TaskVersion[]): Promise<BulkTaskResult[]> {
    return await this.inBatches(tasks, async (batch) => await this.once(['bulk_archive', projectId, batch],
      async (operationId) => (await this.run({ action: 'bulk_archive', projectId, operationId, tasks: batch })).results));
  }

  public updateWorkflow(projectId: string, workflow: ProjectStatus[], moves: { [removedId: string]: string }): Promise<{ workflow: ProjectStatus[]; moved: number }> {
    return this.run({ action: 'workflow_update', projectId, workflow, moves });
  }

  /** Invites user IDs, @usernames or emails, up to 50 at a time. */
  public async invite(projectId: string, targets: readonly string[], role: InviteRole): Promise<InviteOutcome[]> {
    const unique = [...new Set(targets.map((target) => target.trim()).filter(Boolean))];
    if (unique.length > PROJECT_WORK_LIMITS.inviteTargets) throw new Error(`Invite up to ${PROJECT_WORK_LIMITS.inviteTargets} people at a time.`);
    return unique.length ? (await this.run({ action: 'invite_many', projectId, targets: unique, role })).results : [];
  }

  public inviteLink(projectId: string): Promise<ProjectInviteLink> { return this.run({ action: 'invite_link_get', projectId }); }
  public setInviteLink(projectId: string, link: Pick<ProjectInviteLink, 'enabled' | 'role'>, reset = false): Promise<ProjectInviteLink> {
    return this.run({ action: 'invite_link_set', projectId, enabled: link.enabled, role: link.role, reset });
  }
  public previewInviteLink(token: string): Promise<ProjectWorkResult['invite_link_preview']> { return this.run({ action: 'invite_link_preview', token }); }
  public async joinInviteLink(token: string): Promise<string> { return (await this.run({ action: 'invite_link_join', token })).projectId; }

  /** The person's reminders: all of them, one project's or one task's, soonest first. */
  public async reminders(scope: { projectId?: string; taskId?: string } = {}): Promise<ProjectReminder[]> {
    const { reminders } = await this.run({ action: 'reminder_list', ...scope });
    return [...reminders].sort((first, second) => first.remindAt - second.remindAt);
  }

  public async saveReminder(input: ReminderInput): Promise<ProjectReminder> {
    if (input.remindAt <= Date.now()) throw new Error('Choose a time that is still to come.');
    if (input.id) return await this.run({ action: 'reminder_save', ...input, id: input.id });
    return await this.once(['reminder_save', input], async (id) => await this.run({ action: 'reminder_save', ...input, id }));
  }

  public async snoozeReminder(id: string, remindAt: number): Promise<void> { await this.run({ action: 'reminder_snooze', id, remindAt }); }
  /** With `remindAt` a repeating reminder moves on; the answer is when it comes next. Without it the reminder ends. */
  public async finishReminder(id: string, remindAt?: number): Promise<number | null> {
    const result = await this.run({ action: 'reminder_done', id, ...(remindAt === undefined ? {} : { remindAt }) });
    return typeof result.remindAt === 'number' ? result.remindAt : null;
  }
  public async deleteReminder(id: string): Promise<void> { await this.run({ action: 'reminder_delete', id }); }
  public alerts(): Promise<ProjectAlertSettings> { return this.run({ action: 'alerts_get' }); }
  public saveAlerts(settings: ProjectAlertSettings): Promise<ProjectAlertSettings> { return this.run({ action: 'alerts_save', settings }); }

  /** Runs a change with an ID that stays the same until the server has answered. */
  public async once<TResult>(identityParts: readonly unknown[], save: (operationId: string) => Promise<TResult>): Promise<TResult> {
    const identity = JSON.stringify([auth.currentUser?.uid ?? '', ...identityParts]);
    const operationId = this.operations.get(identity) ?? await contentDraftService.newId();
    this.operations.set(identity, operationId);
    try {
      const result = await save(operationId);
      this.operations.delete(identity);
      return result;
    } catch (error: unknown) {
      if (!isUnclearFailure(error)) this.operations.delete(identity);
      throw error;
    }
  }

  private async inBatches(tasks: readonly TaskVersion[], save: (batch: TaskVersion[]) => Promise<BulkTaskResult[]>): Promise<BulkTaskResult[]> {
    const results: BulkTaskResult[] = [];
    for (let start = 0; start < tasks.length; start += PROJECT_WORK_LIMITS.bulkTasks) {
      const batch = tasks.slice(start, start + PROJECT_WORK_LIMITS.bulkTasks).map(({ taskId, version }) => ({ taskId, version }));
      try {
        results.push(...await save(batch));
      } catch (error: unknown) {
        // Earlier batches are saved: report them, and this one as failed, instead of losing the whole answer.
        if (tasks.length <= PROJECT_WORK_LIMITS.bulkTasks) throw error;
        results.push(...batch.map((task): BulkTaskResult => ({ taskId: task.taskId, ok: false, version: task.version, error: projectWorkErrorMessage(error) })));
      }
    }
    return results;
  }
}

export const projectWorkService = new ProjectWorkService();
