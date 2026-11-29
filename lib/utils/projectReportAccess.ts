/**
 * Messages for a failed project report request on the phone (website lib/projects/ProjectReportAccess.ts has the same
 * wording). The callable's error carries the server code (optionally prefixed functions/) and, for a staff preview
 * refusal, details.reason from functions/src/ProjectReportService.ts. Pure, so it is tested without a device.
 */
export const PROJECT_REPORT_MESSAGES = {
  denied: 'This project is not available to you.',
  failed: 'The report could not be made. Try again.',
  previewEnded: 'Your staff preview has ended. Start the preview again from the Projects page to see this report.',
  previewUnavailable: 'Staff preview of this report is not available: preview is no longer offered for Projects, or this account cannot preview it.',
  previewNotMember: 'Staff preview shows reports only for projects your own account is an accepted member of.',
  previewExports: 'Staff preview is read only: sharing the report as a CSV is turned off.',
} as const;

const field = (value: unknown, key: string): unknown => (typeof value === 'object' && value !== null && key in value ? Reflect.get(value, key) : undefined);

export function projectReportFailureMessage(failure: unknown, isPreview: boolean): string {
  const code = String(field(failure, 'code') ?? '').replace(/^functions\//, '');
  const reason = field(field(failure, 'details'), 'reason');
  if (reason === 'staff-preview-ended') return PROJECT_REPORT_MESSAGES.previewEnded;
  if (reason === 'staff-preview-unavailable') return PROJECT_REPORT_MESSAGES.previewUnavailable;
  if (code === 'not-found') return isPreview ? PROJECT_REPORT_MESSAGES.previewNotMember : PROJECT_REPORT_MESSAGES.denied;
  if (code === 'permission-denied') return PROJECT_REPORT_MESSAGES.denied;
  return PROJECT_REPORT_MESSAGES.failed;
}
