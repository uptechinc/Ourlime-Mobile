/**
 * Pure rules for opening project files (task attachments and deliverable evidence). Mirrored by
 * Ourlime-Mobile/lib/services/ProjectFileLinkRules.ts; keep both identical.
 *
 * Files are never opened from a stored download URL (its token bypasses the Storage rules). The client asks the
 * server (action "project_file_link", functions/src/ProjectFileAccessService.ts) for a short-lived signed URL, after
 * the server rechecks the caller's access. Evidence of kind "link" is an ordinary https link and opens directly.
 */
export type ProjectFileTarget =
  | { kind: 'task'; taskId: string; attachmentId: string }
  | { kind: 'evidence'; deliverableId: string; evidenceId: string; revision?: number };

export type ProjectFileLink = { url: string; expiresAt: string; legacy: boolean };

/** Pure. The request body for project_file_link. */
export function projectFileRequest(projectId: string, target: ProjectFileTarget): { action: 'project_file_link'; projectId: string; [key: string]: unknown } {
  if (target.kind === 'task') return { action: 'project_file_link', projectId, taskId: target.taskId, attachmentId: target.attachmentId };
  return { action: 'project_file_link', projectId, deliverableId: target.deliverableId, evidenceId: target.evidenceId, ...(typeof target.revision === 'number' ? { revision: target.revision } : {}) };
}

/** Pure. The server's answer, or an error when it is not a usable https link. */
export function decodeProjectFileLink(value: unknown): ProjectFileLink {
  const source = value && typeof value === 'object' ? value as { [key: string]: unknown } : {};
  const url = typeof source.url === 'string' ? source.url : '';
  if (!/^https?:\/\/\S+$/i.test(url)) throw new Error('This file could not be opened. Try again.');
  return { url, expiresAt: typeof source.expiresAt === 'string' ? source.expiresAt : '', legacy: source.legacy === true };
}

/** Pure. True when an evidence item opens through the server (files); links open directly. */
export function opensThroughServer(item: { kind: string }): boolean {
  return item.kind === 'file';
}

/** Pure. The Storage path a new upload goes to: {folder}/{id}_{safe name}. */
export function projectFilePath(folder: string, id: string, fileName: string): string {
  return `${folder.replace(/\/+$/, '')}/${id}_${fileName.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
}

/** Pure. A short message for a failed open, by server error code. */
export function projectFileOpenError(code: string): string {
  if (code === 'not-found' || code === 'functions/not-found') return 'This file is no longer available to you.';
  if (code === 'permission-denied' || code === 'functions/permission-denied') return 'You do not have access to this file.';
  return 'This file could not be opened. Try again.';
}
