import { auth } from '@/lib/firebaseConfig';
import { contentDraftService } from './ContentDraftService';
import { nativeSessionService } from './NativeSessionService';
import { pageAccessService } from './PageAccessService';
import { reliabilityDecoder } from './ReliabilityDecoderService';
import type { ProjectAutomationRuleId, ProjectAutomationView } from '@/lib/types/project';

export const PROJECT_AUTOMATION_RULE_IDS: readonly ProjectAutomationRuleId[] = ['due_reminders', 'auto_complete'];
/** Same wording as the website (functions/src/ProjectAutomationRules.ts PROJECT_AUTOMATION_COPY). */
export const PROJECT_AUTOMATION_COPY: { [rule in ProjectAutomationRuleId]: { label: string; description: string } } = {
  due_reminders: { label: 'Due-date reminders', description: 'People on an open task get one reminder when it is due within 24 hours.' },
  auto_complete: { label: 'Finish tasks when the checklist is done', description: 'Ticking the last open checklist item moves the task to Done.' },
};

/** 'off': the server has automations switched off (EPROJECTS_AUTOMATIONS); settings hide the section. */
export type ProjectAutomationState = { state: 'off' } | { state: 'ready'; view: ProjectAutomationView; canManage: boolean };
type Source = { [key: string]: unknown };

const object = (value: unknown): Source => (value && typeof value === 'object' && !Array.isArray(value) ? value as Source : {});
const flags = (value: unknown): { [rule in ProjectAutomationRuleId]: boolean } => {
  const source = object(value);
  return { due_reminders: source.due_reminders === true, auto_complete: source.auto_complete === true };
};

/**
 * Project automations for the app (website lib/projects/ProjectAutomationClientService.ts): automations_get and
 * automations_update through the mutateProjectMembership callable, the same server code the website route runs.
 * A change keeps one operation ID until the server answers definitely, so a retry after a lost response applies once.
 */
export class ProjectAutomationService {
  private static instance: ProjectAutomationService;
  private readonly operations = new Map<string, string>();
  private constructor() {}
  public static getInstance(): ProjectAutomationService { return this.instance ??= new ProjectAutomationService(); }

  public decode(value: unknown): ProjectAutomationView {
    const source = object(value);
    return {
      rules: flags(source.rules), paused: flags(source.paused),
      revision: typeof source.revision === 'number' && Number.isSafeInteger(source.revision) && source.revision >= 0 ? source.revision : 0,
      updatedAt: typeof source.updatedAt === 'string' ? source.updatedAt : null,
      hourlyQuota: typeof source.hourlyQuota === 'number' ? source.hourlyQuota : 0,
      projectActive: source.projectActive === true,
    };
  }

  /** True for the server's "switched off" refusal (failed-precondition with details.reason 'feature-off'). */
  public isFeatureOff(error: unknown): boolean {
    if (!error || typeof error !== 'object') return false;
    const details = 'details' in error ? object((error as { details?: unknown }).details) : {};
    return details.reason === 'feature-off';
  }

  public async load(projectId: string): Promise<ProjectAutomationState> {
    try {
      const result = await this.call({ action: 'automations_get', projectId }, false);
      return { state: 'ready', view: this.decode(result.automations), canManage: result.canManage === true };
    } catch (error: unknown) {
      if (this.isFeatureOff(error)) return { state: 'off' };
      throw error;
    }
  }

  public async update(projectId: string, revision: number, rules: Partial<{ [rule in ProjectAutomationRuleId]: boolean }>): Promise<ProjectAutomationView> {
    const identity = JSON.stringify([projectId, revision, rules]);
    const operationId = this.operations.get(identity) ?? await contentDraftService.newId();
    this.operations.set(identity, operationId);
    try {
      const result = await this.call({ action: 'automations_update', projectId, operationId, revision, rules }, true);
      this.operations.delete(identity);
      return this.decode(result.automations);
    } catch (error: unknown) {
      const code = error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code).replace(/^functions\//, '') : '';
      if (['invalid-argument', 'permission-denied', 'not-found', 'failed-precondition', 'aborted', 'already-exists', 'unauthenticated'].includes(code)) this.operations.delete(identity);
      throw error;
    }
  }

  private async call(request: Source, mutation: boolean): Promise<Source> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('You must be signed in to use projects.');
    if (mutation) pageAccessService.assertMutation('/projectManagement');
    await nativeSessionService.ensure(userId);
    const { getFunctions, httpsCallable } = await import('@react-native-firebase/functions');
    const result = await httpsCallable(getFunctions(), 'mutateProjectMembership')(request);
    nativeSessionService.assertOwner(userId);
    return reliabilityDecoder.object(result.data) as Source;
  }
}

export const projectAutomationService = ProjectAutomationService.getInstance();
