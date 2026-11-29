import { describe, expect, test } from 'bun:test';
import { decodeProjectFileLink, opensThroughServer, projectFileOpenError, projectFilePath, projectFileRequest } from './ProjectFileLinkRules.ts';

describe('project file link rules (app mirror of the website rules)', () => {
  test('builds one request per target', () => {
    expect(projectFileRequest('p1', { kind: 'task', taskId: 't1', attachmentId: 'a1' })).toEqual({ action: 'project_file_link', projectId: 'p1', taskId: 't1', attachmentId: 'a1' });
    expect(projectFileRequest('p1', { kind: 'evidence', deliverableId: 'd1', evidenceId: 'e1', revision: 3 })).toEqual({ action: 'project_file_link', projectId: 'p1', deliverableId: 'd1', evidenceId: 'e1', revision: 3 });
  });

  test('accepts only an http(s) link from the server', () => {
    expect(decodeProjectFileLink({ url: 'https://storage.googleapis.com/b/x?sig=1', expiresAt: 'x', legacy: false }).url).toBe('https://storage.googleapis.com/b/x?sig=1');
    expect(() => decodeProjectFileLink({ url: 'file:///etc/passwd' })).toThrow();
    expect(() => decodeProjectFileLink(undefined)).toThrow();
  });

  test('files open through the server, links directly; paths are sanitized', () => {
    expect(opensThroughServer({ kind: 'file' })).toBe(true);
    expect(opensThroughServer({ kind: 'link' })).toBe(false);
    expect(projectFilePath('projects/p1/tasks/t1', 'id1', 'a b.pdf')).toBe('projects/p1/tasks/t1/id1_a_b.pdf');
    expect(projectFileOpenError('functions/not-found')).toBe('This file is no longer available to you.');
  });
});
