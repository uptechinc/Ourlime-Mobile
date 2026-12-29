import type { Milestone, ProjectRecord, Task, TeamMember } from '@/lib/types/project';

/** What is kept on the phone for one project, so it opens at once and without a connection. */
export type ProjectCacheParts = { tasks: Task[]; milestones: Milestone[]; members: TeamMember[]; project: ProjectRecord };
export type ProjectCachePart = keyof ProjectCacheParts;

const NAMESPACE = 'project-workspaces';
const SCHEMA_VERSION = 1;
const RETENTION_MS = 14 * 24 * 60 * 60 * 1000;
/** Four records per project: the twelve most recently opened projects are kept. */
const MAXIMUM_RECORDS = 48;
const MAXIMUM_TASKS = 2000;
/** Several quick changes make one write. */
const WRITE_DELAY_MS = 1500;

type CacheModule = typeof import('./LocalCacheService');
type StoredProject = Omit<ProjectRecord, 'updatedAt' | 'createdAt' | 'statusChangedAt'> & { updatedAt: string; createdAt: string; statusChangedAt: string | null };

const readDate = (value: unknown): Date => {
  const date = new Date(typeof value === 'string' ? value : 0);
  return Number.isNaN(date.getTime()) ? new Date(0) : date;
};

/**
 * A disk copy of the last tasks, milestones, people and settings of the projects this person opens. Only the live
 * listeners write it, it is private to the account, and it is deleted as soon as the server refuses access.
 */
export class ProjectWorkspaceCacheService {
  private readonly pending = new Map<string, { timer: ReturnType<typeof setTimeout>; write: () => Promise<void> }>();

  // Loaded when first needed: the SQLite module is native, and the services that use this one also run in unit tests.
  public constructor(private readonly load: () => Promise<Pick<CacheModule, 'localCacheService'>> = () => import('./LocalCacheService')) {}

  public async read<Part extends ProjectCachePart>(userId: string, projectId: string, part: Part): Promise<ProjectCacheParts[Part] | null> {
    try {
      const { localCacheService } = await this.load();
      const record = await localCacheService.read<unknown>(userId, NAMESPACE, `${projectId}:${part}`, SCHEMA_VERSION);
      if (!record || record.isExpired) return null;
      if (part === 'project') return this.reviveProject(record.data as StoredProject) as ProjectCacheParts[Part];
      return Array.isArray(record.data) ? record.data as ProjectCacheParts[Part] : null;
    } catch (error: unknown) {
      console.warn('[ProjectWorkspaceCacheService.read] Error:', error instanceof Error ? error.message : 'saved copy not readable');
      return null;
    }
  }

  /** Saves shortly after the last change. */
  public save<Part extends ProjectCachePart>(userId: string, projectId: string, part: Part, data: ProjectCacheParts[Part]): void {
    const key = `${userId}:${projectId}:${part}`;
    const previous = this.pending.get(key);
    if (previous) clearTimeout(previous.timer);
    const write = async (): Promise<void> => {
      this.pending.delete(key);
      try {
        const { localCacheService } = await this.load();
        await localCacheService.write(userId, NAMESPACE, `${projectId}:${part}`, this.toStored(part, data), { expiresAt: Date.now() + RETENTION_MS, schemaVersion: SCHEMA_VERSION });
        await localCacheService.prune({ userId, namespace: NAMESPACE, maximumRecords: MAXIMUM_RECORDS });
      } catch (error: unknown) {
        console.warn('[ProjectWorkspaceCacheService.save] Error:', error instanceof Error ? error.message : 'copy not saved');
      }
    };
    this.pending.set(key, { timer: setTimeout(() => void write(), WRITE_DELAY_MS), write });
  }

  /** Writes what is waiting for one project now (its screen closed). */
  public flush(userId: string, projectId: string): void {
    for (const [key, entry] of this.pending) {
      if (!key.startsWith(`${userId}:${projectId}:`)) continue;
      clearTimeout(entry.timer);
      void entry.write();
    }
  }

  /** Drops waiting writes without saving them (the account signed out). */
  public discard(userId: string): void {
    for (const [key, entry] of this.pending) {
      if (!key.startsWith(`${userId}:`)) continue;
      clearTimeout(entry.timer);
      this.pending.delete(key);
    }
  }

  public async forget(userId: string, projectId: string): Promise<void> {
    for (const [key, entry] of this.pending) {
      if (!key.startsWith(`${userId}:${projectId}:`)) continue;
      clearTimeout(entry.timer);
      this.pending.delete(key);
    }
    try {
      const { localCacheService } = await this.load();
      const parts: ProjectCachePart[] = ['tasks', 'milestones', 'members', 'project'];
      await Promise.all(parts.map((part) => localCacheService.remove(userId, NAMESPACE, `${projectId}:${part}`)));
    } catch (error: unknown) {
      console.warn('[ProjectWorkspaceCacheService.forget] Error:', error instanceof Error ? error.message : 'copy not removed');
    }
  }

  private toStored(part: ProjectCachePart, data: ProjectCacheParts[ProjectCachePart]): unknown {
    // Old history arrays and other people's time are not needed to show a project.
    if (part === 'tasks') return (data as Task[]).slice(0, MAXIMUM_TASKS).map((task) => ({ ...task, auditLog: [], timeEntries: [] }));
    return data;
  }

  private reviveProject(stored: StoredProject): ProjectRecord | null {
    if (!stored || typeof stored !== 'object' || typeof stored.id !== 'string') return null;
    return { ...stored, updatedAt: readDate(stored.updatedAt), createdAt: readDate(stored.createdAt), statusChangedAt: stored.statusChangedAt ? readDate(stored.statusChangedAt) : null };
  }
}

export const projectWorkspaceCacheService = new ProjectWorkspaceCacheService();
