import type { ProjectReport } from '@/lib/types/project';
import { projectSpreadsheetText } from '@/lib/utils/projectExportText';

/**
 * Pure CSV building for the app's project exports (no file system, no share sheet), so the escaping and the report rows
 * can be tested without a device. Every cell is quoted, quotes are doubled, and project-supplied text goes through
 * projectSpreadsheetText (the same helper as the website) so a spreadsheet shows it literally.
 */
export type ProjectCsvColumn = { header: string; key: string };
export type ProjectCsvRow = { [key: string]: string };

const quote = (value: string): string => `"${value.replace(/"/g, '""')}"`;

/** A UTF-8 CSV with a byte-order mark and CRLF rows, the same layout MobileExportService.exportToCsv writes. */
export function projectCsvText(columns: readonly ProjectCsvColumn[], rows: readonly ProjectCsvRow[]): string {
  const header = columns.map((column) => quote(column.header)).join(',');
  const body = rows.map((row) => columns.map((column) => quote(row[column.key] ?? '')).join(','));
  return `﻿${[header, ...body].join('\r\n')}`;
}

export const PROJECT_REPORT_CSV_COLUMNS: readonly ProjectCsvColumn[] = [
  { header: 'Section', key: 'section' }, { header: 'Item', key: 'item' }, { header: 'Detail', key: 'detail' }, { header: 'Value', key: 'value' },
];

/**
 * The server's project report (project_report) as rows: one per figure and per listed record. Every number comes from
 * the report; nothing is totalled here.
 */
export function projectReportCsvRows(report: ProjectReport, nameOf: (uid: string) => string): ProjectCsvRow[] {
  const rows: ProjectCsvRow[] = [];
  const add = (section: string, item: string, detail: string, value: string | number): void => {
    rows.push({ section: projectSpreadsheetText(section), item: projectSpreadsheetText(item), detail: projectSpreadsheetText(detail), value: projectSpreadsheetText(value) });
  };
  add('Project', report.project.name, `Status ${report.project.status}`, `${report.project.progress}%`);
  add('Tasks', 'Total', '', report.tasks.total);
  add('Tasks', 'To do / In progress / Done', '', `${report.tasks.todo} / ${report.tasks.inProgress} / ${report.tasks.done}`);
  add('Tasks', 'Overdue', '', report.tasks.overdue);
  add('Tasks', 'Waiting on other tasks', '', report.tasks.waiting);
  add('Tasks', 'Date conflicts', '', report.tasks.conflicts);
  add('Tasks', 'Estimated hours', '', report.tasks.estimateHours);
  for (const task of report.tasks.rows) add('Task', task.title, [task.status, task.dueDate ? `due ${task.dueDate}` : '', task.overdue ? 'overdue' : '', task.waiting ? 'waiting' : ''].filter(Boolean).join(', '), task.estimateHours);
  for (const milestone of report.milestones) add('Milestone', milestone.name, milestone.dueDate ? `due ${milestone.dueDate}` : 'no date', `${milestone.doneCount}/${milestone.taskCount} tasks done${milestone.completed ? ', complete' : ''}`);
  if (report.deliverables) for (const deliverable of report.deliverables.rows) add('Deliverable', deliverable.title, `owner ${nameOf(deliverable.ownerId)}${deliverable.dueDate ? `, due ${deliverable.dueDate}` : ''}`, `${deliverable.status} (version ${deliverable.revision})`);
  if (report.registers) {
    for (const risk of report.registers.risks.rows) add('Risk', risk.title, `likelihood ${risk.likelihood}, impact ${risk.impact}`, risk.status);
    for (const issue of report.registers.issues.rows) add('Issue', issue.title, `severity ${issue.severity}`, issue.status);
    for (const [status, count] of Object.entries(report.registers.changeRequests.counts)) add('Change requests', status, '', count);
    add('Decisions', 'Recorded', '', report.registers.decisions);
  }
  if (report.time) {
    add('Time', report.time.scope === 'team' ? 'Team total (minutes)' : 'Your total (minutes)', '', report.time.totalMinutes);
    for (const member of report.time.byMember) add('Time by person', nameOf(member.userId), 'minutes', member.minutes);
  }
  if (report.outcome) add('Outcome', 'Summary', `${report.outcome.acceptedCount} accepted deliverables`, report.outcome.summary);
  if (report.truncated.length) add('Note', 'Report limited', `Partial counts for ${report.truncated.join(', ')}`, '');
  return rows;
}
