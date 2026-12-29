import { readAuditChange } from './ProjectTaskActivityRules';
import { collection, getDocs, limit, orderBy, query, startAfter, type QueryDocumentSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebaseConfig';
import type { Comment, TaskAuditLogEntry } from '@/lib/types/project';

/**
 * eProjects Wave 2: task comments and the task audit trail are subcollections written only by the server
 * (website functions/src/TaskThreadService.ts):
 *   projects/{projectId}/tasks/{taskId}/comments/{commentId}
 *   projects/{projectId}/tasks/{taskId}/audit/{entryId}
 * Accepted members read them newest first, a page at a time. Tasks written before the migration
 * (functions/scripts/migrate-task-threads.cjs) still carry the old arrays, which are merged in as a fallback (an entry
 * in both places counts once; the subcollection copy wins).
 */
export const TASK_THREAD_PAGE_SIZE = 20;

export type TaskThreadKind = 'comments' | 'audit';
export type TaskThreadPage<TEntry> = { entries: TEntry[]; cursor: QueryDocumentSnapshot | null; hasMore: boolean };

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export class ProjectTaskThreadService {
  private static instance: ProjectTaskThreadService;

  public static getInstance(): ProjectTaskThreadService {
    if (!ProjectTaskThreadService.instance) ProjectTaskThreadService.instance = new ProjectTaskThreadService();
    return ProjectTaskThreadService.instance;
  }

  public async commentPage(projectId: string, taskId: string, after: QueryDocumentSnapshot | null): Promise<TaskThreadPage<Comment>> {
    const page = await this.page(projectId, taskId, 'comments', after);
    return { ...page, entries: page.documents.flatMap((document): Comment[] => {
      const data = document.data();
      const content = text(data.content);
      if (!content) return [];
      const userId = text(data.userId) || text(data.author);
      return [{
        id: document.id, author: userId, userId, authorName: text(data.authorName), content, timestamp: text(data.timestamp),
        ...(text(data.editedAt) ? { editedAt: text(data.editedAt) } : {}),
        mentions: Array.isArray(data.mentions) ? data.mentions.filter((entry): entry is string => typeof entry === 'string') : [],
      }];
    }) };
  }

  public async auditPage(projectId: string, taskId: string, after: QueryDocumentSnapshot | null): Promise<TaskThreadPage<TaskAuditLogEntry>> {
    const page = await this.page(projectId, taskId, 'audit', after);
    return { ...page, entries: page.documents.flatMap((document): TaskAuditLogEntry[] => {
      const data = document.data();
      const timestamp = text(data.timestamp);
      if (!timestamp) return [];
      return [{ id: document.id, action: text(data.action), detail: text(data.detail), userId: text(data.userId), timestamp, ...readAuditChange(data) }];
    }) };
  }

  /**
   * Newest first: the loaded subcollection entries plus the legacy array entries they do not already include. Legacy
   * entries older than the oldest loaded entry wait until every page is loaded, so paging stays in order.
   */
  public merge<TEntry extends { id: string; timestamp: string }>(loaded: readonly TEntry[], legacy: readonly TEntry[], hasMore: boolean): TEntry[] {
    const ids = new Set(loaded.map((entry) => entry.id));
    const oldest = loaded.length ? loaded[loaded.length - 1].timestamp : '';
    const extra = legacy.filter((entry) => !ids.has(entry.id) && (!hasMore || !oldest || entry.timestamp >= oldest));
    return [...loaded, ...extra].sort((first, second) => second.timestamp.localeCompare(first.timestamp));
  }

  private async page(projectId: string, taskId: string, kind: TaskThreadKind, after: QueryDocumentSnapshot | null): Promise<{ documents: QueryDocumentSnapshot[]; cursor: QueryDocumentSnapshot | null; hasMore: boolean }> {
    const source = collection(db, 'projects', projectId, 'tasks', taskId, kind);
    const snapshot = await getDocs(after
      ? query(source, orderBy('timestamp', 'desc'), startAfter(after), limit(TASK_THREAD_PAGE_SIZE + 1))
      : query(source, orderBy('timestamp', 'desc'), limit(TASK_THREAD_PAGE_SIZE + 1)));
    const documents = snapshot.docs.slice(0, TASK_THREAD_PAGE_SIZE);
    return { documents, cursor: documents[documents.length - 1] ?? null, hasMore: snapshot.size > TASK_THREAD_PAGE_SIZE };
  }
}

export const projectTaskThreadService = ProjectTaskThreadService.getInstance();
