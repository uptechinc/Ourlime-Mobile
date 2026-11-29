import { describe, expect, test } from 'bun:test';

const { PROJECT_REPORT_MESSAGES, projectReportFailureMessage } = await import('./projectReportAccess.ts');

const callableError = (code, details) => Object.assign(new Error('server message'), { code, details });

describe('projectReportFailureMessage', () => {
  test('staff preview refusals are explained, with or without the functions/ prefix', () => {
    expect(projectReportFailureMessage(callableError('functions/permission-denied', { reason: 'staff-preview-ended' }), true)).toBe(PROJECT_REPORT_MESSAGES.previewEnded);
    expect(projectReportFailureMessage(callableError('permission-denied', { reason: 'staff-preview-unavailable' }), true)).toBe(PROJECT_REPORT_MESSAGES.previewUnavailable);
    expect(projectReportFailureMessage(callableError('not-found'), true)).toBe(PROJECT_REPORT_MESSAGES.previewNotMember);
  });

  test('outside preview: refusals say unavailable; network and unknown failures are retryable', () => {
    expect(projectReportFailureMessage(callableError('functions/not-found'), false)).toBe(PROJECT_REPORT_MESSAGES.denied);
    expect(projectReportFailureMessage(callableError('permission-denied'), false)).toBe(PROJECT_REPORT_MESSAGES.denied);
    expect(projectReportFailureMessage(callableError('functions/unavailable'), false)).toBe(PROJECT_REPORT_MESSAGES.failed);
    expect(projectReportFailureMessage(new Error('offline'), true)).toBe(PROJECT_REPORT_MESSAGES.failed);
    expect(projectReportFailureMessage(null, false)).toBe(PROJECT_REPORT_MESSAGES.failed);
  });

  test('the wording matches the website helper', async () => {
    const { readFile } = await import('node:fs/promises');
    const web = await readFile(new URL('../../../lib/projects/ProjectReportAccess.ts', import.meta.url), 'utf8').catch(() => '');
    if (!web) return; // The app repository can be checked out on its own.
    for (const key of ['denied', 'failed', 'previewEnded', 'previewUnavailable', 'previewNotMember']) expect(web).toContain(`${key}: '${PROJECT_REPORT_MESSAGES[key]}'`);
  });
});
