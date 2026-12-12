import { auth } from '@/lib/firebaseConfig';
import { contentDraftService } from './ContentDraftService';
import { nativeSessionService } from './NativeSessionService';
import { pageAccessService } from './PageAccessService';
import { projectOperationsService } from './ProjectOperationsService';
import { reliabilityDecoder } from './ReliabilityDecoderService';
import type { ProjectContext, ProjectLinkKind, ProjectLinkView, PublicProjectView } from '@/lib/types/project';

type Source = { [key: string]: unknown };

export const ORGANIZATION_NAME_LIMIT = 120;
/** Ourlime record IDs as the server accepts them. */
const RECORD_ID = /^[A-Za-z0-9_-]{1,150}$/;

/**
 * eProjects Wave 3 (website functions/src/ProjectConnectionService.ts), through the mutateProjectMembership callable:
 *   link_list / link_add / link_remove  links from a project or task to Ourlime Events and Jobs (IDs only; titles come
 *                                       from the authoritative record, and closed or private ones read as unavailable)
 *   context_update                      who the project is for: personal, organization (with a name) or public
 *   public_project_get                  the read-only public project page (server flag EPROJECTS_PUBLIC_PAGES)
 * Changes carry an operation ID that is kept until the server answers, so a retry is not applied twice.
 */
export class ProjectConnectionService {
  private static instance: ProjectConnectionService;
  private readonly operations = new Map<string, string>();
  private constructor() {}
  public static getInstance(): ProjectConnectionService { return this.instance ??= new ProjectConnectionService(); }

  /** A pasted Event or Job link (…/events/ID, …/jobs/ID) or a bare ID; null when it is neither. */
  public parseTarget(input: string, fallbackKind: ProjectLinkKind): { kind: ProjectLinkKind; targetId: string } | null {
    const value = input.trim();
    const match = /\/(events|jobs)\/([A-Za-z0-9_-]{1,150})(?:[/?#]|$)/.exec(value);
    if (match) return { kind: match[1] === 'jobs' ? 'job' : 'event', targetId: match[2] };
    return RECORD_ID.test(value) ? { kind: fallbackKind, targetId: value } : null;
  }

  public async listLinks(projectId: string): Promise<ProjectLinkView[]> {
    const result = await this.call({ action: 'link_list', projectId }, false);
    return (Array.isArray(result.links) ? result.links : []).flatMap((entry) => {
      const link = this.decodeLink(entry);
      return link ? [link] : [];
    });
  }

  public async addLink(projectId: string, kind: ProjectLinkKind, targetId: string, taskId = ''): Promise<ProjectLinkView | null> {
    const result = await this.send(['link_add', projectId, kind, targetId, taskId], { action: 'link_add', projectId, kind, targetId, ...(taskId ? { taskId } : {}) });
    return this.decodeLink(result.link);
  }

  public async removeLink(projectId: string, linkId: string): Promise<void> {
    await this.send(['link_remove', projectId, linkId], { action: 'link_remove', projectId, linkId });
  }

  public async updateContext(projectId: string, context: ProjectContext, organizationName: string): Promise<void> {
    const name = context === 'organization' ? organizationName.trim().slice(0, ORGANIZATION_NAME_LIMIT) : '';
    await this.send(['context_update', projectId, context, name], { action: 'context_update', projectId, context, ...(name ? { organizationName: name } : {}) });
  }

  /** Null when the project is not public (or public pages are switched off): the server answers "not found". */
  public async publicProject(projectId: string): Promise<PublicProjectView | null> {
    try {
      const result = await this.call({ action: 'public_project_get', projectId }, false);
      return this.decodePublic(result.project);
    } catch (error: unknown) {
      if (this.code(error) === 'not-found') return null;
      throw error;
    }
  }

  private decodeLink(value: unknown): ProjectLinkView | null {
    const source = this.object(value);
    const id = this.text(source.id); const targetId = this.text(source.targetId);
    if (!id || !targetId) return null;
    return {
      id, targetId, kind: source.kind === 'job' ? 'job' : 'event', taskId: this.text(source.taskId), available: source.available === true,
      title: this.text(source.title), date: this.text(source.date), createdBy: this.text(source.createdBy), createdAt: this.text(source.createdAt),
    };
  }

  private decodePublic(value: unknown): PublicProjectView | null {
    const source = this.object(value);
    if (!this.text(source.id)) return null;
    const tasks = this.object(source.tasks); const milestones = this.object(source.milestones);
    const context = source.context === 'organization' || source.context === 'public' ? source.context : 'personal';
    return {
      id: this.text(source.id), name: this.text(source.name) || 'Untitled project', description: this.text(source.description), status: this.text(source.status),
      progress: this.count(source.progress), tags: Array.isArray(source.tags) ? source.tags.filter((tag): tag is string => typeof tag === 'string') : [],
      context, organizationName: this.text(source.organizationName), ownerName: this.text(source.ownerName), memberCount: this.count(source.memberCount),
      tasks: { total: this.count(tasks.total), done: this.count(tasks.done), open: this.count(tasks.open) },
      milestones: { total: this.count(milestones.total), completed: this.count(milestones.completed), nextDueDate: this.text(milestones.nextDueDate) },
      links: (Array.isArray(source.links) ? source.links : []).flatMap((entry) => {
        const link = this.object(entry); const targetId = this.text(link.targetId);
        return targetId ? [{ kind: link.kind === 'job' ? 'job' as const : 'event' as const, targetId, title: this.text(link.title), date: this.text(link.date) }] : [];
      }),
      dueDate: this.text(source.dueDate), updatedAt: this.text(source.updatedAt),
    };
  }

  private async send(identityParts: unknown[], request: Source): Promise<Source> {
    const identity = JSON.stringify([this.requireUserId(), ...identityParts]);
    const operationId = this.operations.get(identity) ?? await contentDraftService.newId();
    this.operations.set(identity, operationId);
    try {
      const result = await this.call({ ...request, operationId }, true);
      this.operations.delete(identity);
      return result;
    } catch (error: unknown) {
      if (projectOperationsService.isDefiniteRefusal(error)) this.operations.delete(identity);
      throw error;
    }
  }

  private async call(request: Source, mutation: boolean): Promise<Source> {
    const userId = this.requireUserId();
    if (mutation) pageAccessService.assertMutation('/projectManagement');
    await nativeSessionService.ensure(userId);
    const { getFunctions, httpsCallable } = await import('@react-native-firebase/functions');
    const result = await httpsCallable(getFunctions(), 'mutateProjectMembership')(request);
    nativeSessionService.assertOwner(userId);
    return reliabilityDecoder.object(result.data) as Source;
  }

  private code(error: unknown): string {
    return error && typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code).replace(/^functions\//, '') : '';
  }
  private requireUserId(): string {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('You must be signed in to use projects.');
    return userId;
  }
  private object(value: unknown): Source { return value && typeof value === 'object' && !Array.isArray(value) ? value as Source : {}; }
  private text(value: unknown): string { return typeof value === 'string' ? value : ''; }
  private count(value: unknown): number { return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0; }
}

export const projectConnectionService = ProjectConnectionService.getInstance();
