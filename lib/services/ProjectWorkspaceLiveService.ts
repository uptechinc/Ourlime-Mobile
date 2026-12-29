import { projectWorkspaceCacheService, type ProjectWorkspaceCacheService } from './ProjectWorkspaceCacheService';
import { projectTaskOverlay, type ProjectTaskOverlay } from './ProjectTaskOverlay';
import type { ProjectWorkspacePageUpdate } from './ProjectWorkspacePageService';
import type { Milestone, Task } from '@/lib/types/project';

type Subscribe<Entry> = (onUpdate: (update: ProjectWorkspacePageUpdate<Entry>) => void, onError: (error: Error) => void) => () => void;
type LiveInput<Entry> = {
  viewerId: string;
  projectId: string;
  /** False once another account is active: nothing is shown or saved any more. */
  isCurrent: () => boolean;
  subscribe: Subscribe<Entry>;
  onUpdate: (update: ProjectWorkspacePageUpdate<Entry>) => void;
  onError: (error: Error) => void;
};

/**
 * A live list that starts from the copy on the phone and shows this person's changes before the server confirms them.
 * The saved copy is announced as entries followed by "loading", so screens show it while they know it is not live yet.
 */
export class ProjectWorkspaceLiveService {
  public constructor(
    private readonly cache: Pick<ProjectWorkspaceCacheService, 'read' | 'save' | 'flush' | 'discard' | 'forget'> = projectWorkspaceCacheService,
    private readonly overlay: Pick<ProjectTaskOverlay, 'apply' | 'subscribe'> = projectTaskOverlay,
  ) {}

  public tasks(input: LiveInput<Task>): () => void {
    return this.start('tasks', input, (entries) => this.overlay.apply(input.projectId, entries), (listener) => this.overlay.subscribe(input.projectId, listener));
  }

  public milestones(input: LiveInput<Milestone>): () => void {
    return this.start('milestones', input, (entries) => entries, () => () => undefined);
  }

  private start<Entry extends Task | Milestone>(
    part: 'tasks' | 'milestones', input: LiveInput<Entry>, present: (entries: Entry[]) => Entry[], watchChanges: (listener: () => void) => () => void,
  ): () => void {
    const { viewerId, projectId, isCurrent, subscribe, onUpdate, onError } = input;
    let active = true;
    let entries: Entry[] | null = null;
    let live = false;
    const show = (): void => {
      if (!active || !entries || !isCurrent()) return;
      onUpdate({ status: 'ready', entries: present(entries) });
      if (!live) onUpdate({ status: 'loading' });
    };
    void this.cache.read(viewerId, projectId, part).then((saved) => {
      if (!saved || entries) return;
      entries = saved as Entry[];
      show();
    });
    const stopChanges = watchChanges(show);
    const stopSource = subscribe((update) => {
      if (!active || !isCurrent()) return;
      if (update.status === 'loading') { live = false; onUpdate(update); return; }
      entries = update.entries;
      live = true;
      this.cache.save(viewerId, projectId, part, update.entries as Task[] & Milestone[]);
      show();
    }, (error) => {
      if (!active) return;
      const code = 'code' in error ? String(error.code) : '';
      if (code.includes('permission-denied') || code.includes('not-found')) void this.cache.forget(viewerId, projectId);
      onError(error);
    });
    return () => {
      active = false;
      stopChanges();
      stopSource();
      if (isCurrent()) this.cache.flush(viewerId, projectId);
      else this.cache.discard(viewerId);
    };
  }
}

export const projectWorkspaceLiveService = new ProjectWorkspaceLiveService();
