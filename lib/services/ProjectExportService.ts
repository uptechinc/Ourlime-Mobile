import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { AppState, Platform, type NativeEventSubscription } from 'react-native';
import { contentDraftService } from '@/lib/services/ContentDraftService';
import type { Milestone, ProjectRecord, ProjectReport, Task, TeamMember } from '@/lib/types/project';
import { escapeProjectHtml, projectSpreadsheetText } from '@/lib/utils/projectExportText';
import { PROJECT_REPORT_CSV_COLUMNS, projectCsvText, projectReportCsvRows } from '@/lib/utils/projectReportCsv';
import { TemporaryShareCleanup, shareTemporaryFile, type TemporaryShareFiles, type TemporaryShareOutcome } from '@/lib/utils/projectTemporaryShare';

const DEVICE_FILES: TemporaryShareFiles = {
  makeDirectory: (uri) => FileSystem.makeDirectoryAsync(uri, { intermediates: true }),
  write: (uri, contents) => FileSystem.writeAsStringAsync(uri, contents, { encoding: FileSystem.EncodingType.UTF8 }),
  remove: (uri) => FileSystem.deleteAsync(uri, { idempotent: true }),
  list: (uri) => FileSystem.readDirectoryAsync(uri),
  sharingAvailable: () => Sharing.isAvailableAsync(),
  share: async (uri, options) => { await Sharing.shareAsync(uri, options); },
};
/** Removes export folders kept after an Android share (lib/utils/projectTemporaryShare). */
const shareCleanup = new TemporaryShareCleanup(DEVICE_FILES);
const fileSafe = (value: string): string => value.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
const today = (): string => new Date().toISOString().slice(0, 10);

/**
 * Website lib/projects/ProjectExportService.ts on the phone: the tasks CSV, the report CSV and the printable project
 * summary (an HTML page the viewer can print or save as PDF) are written to a private temporary folder, handed to the
 * share sheet and removed afterwards (lib/utils/projectTemporaryShare). On Android a shared folder is removed later,
 * once the receiving app has had time to read it: on the next export, on the next return to the foreground, or by the
 * stale-folder sweep that installCacheCleanup runs at startup and on every foreground.
 */
export class ProjectExportService {
  private static instance: ProjectExportService;
  private appStateSubscription: NativeEventSubscription | null = null;

  private constructor() {}

  public static getInstance(): ProjectExportService {
    if (!ProjectExportService.instance) ProjectExportService.instance = new ProjectExportService();
    return ProjectExportService.instance;
  }

  /** Called once at app start (app/_layout.tsx): sweeps stale export folders now and on every return to the foreground. */
  public installCacheCleanup(): void {
    if (this.appStateSubscription) return;
    const run = () => { void shareCleanup.onForeground(FileSystem.cacheDirectory).catch((failure: unknown) => console.error('[ProjectExportService.installCacheCleanup] Error:', failure)); };
    this.appStateSubscription = AppState.addEventListener('change', (state) => { if (state === 'active') run(); });
    run();
  }

  private assigneeNames(task: Task, memberNames: Map<string, string>): string {
    if (task.assignedToAll) return 'All Team Members';
    if (task.assignees && task.assignees.length > 0) return task.assignees.map((id) => memberNames.get(id) || 'Unknown').join(', ');
    return memberNames.get(task.assignee) || 'Unassigned';
  }

  private memberNames(teamMembers: TeamMember[]): Map<string, string> {
    return new Map(teamMembers.map((member) => [member.id, member.name]));
  }

  /** Same columns as the website's exportTasksToCsv. */
  public async exportTasksToCsv(project: ProjectRecord, tasks: Task[], teamMembers: TeamMember[], canShare: () => boolean = () => true): Promise<void> {
    const names = this.memberNames(teamMembers);
    const rows = tasks.map((task) => {
      const completedSubtasks = task.subTasks.filter((subTask) => subTask.completed).length;
      return {
        title: projectSpreadsheetText(task.title),
        status: projectSpreadsheetText(task.status),
        priority: projectSpreadsheetText(task.priority),
        assignees: projectSpreadsheetText(this.assigneeNames(task, names)),
        dueDate: projectSpreadsheetText(task.dueDate || 'No due date'),
        estimatedTime: String(task.estimatedTime || 0),
        timeSpent: String(task.timeEntries.reduce((sum, entry) => sum + (entry.duration || 0), 0)),
        subtasks: task.subTasks.length > 0 ? `${completedSubtasks}/${task.subTasks.length}` : 'None',
        tags: projectSpreadsheetText(task.tags.join(', ')),
        createdAt: task.createdAt ? new Date(task.createdAt).toLocaleDateString() : '',
      };
    });
    await this.share(`${fileSafe(project.name)}_tasks_${today()}.csv`, projectCsvText([
      { header: 'Task Title', key: 'title' }, { header: 'Status', key: 'status' }, { header: 'Priority', key: 'priority' },
      { header: 'Assignees', key: 'assignees' }, { header: 'Due Date', key: 'dueDate' }, { header: 'Estimated Hours', key: 'estimatedTime' },
      { header: 'Time Spent (Minutes)', key: 'timeSpent' }, { header: 'Subtasks Progress', key: 'subtasks' }, { header: 'Tags', key: 'tags' },
      { header: 'Created At', key: 'createdAt' },
    ], rows), 'csv', canShare);
  }

  /** Same columns as the website's timesheet CSV (ProjectTimesheetsTab). */
  public async exportTimesheetToCsv(project: ProjectRecord, entries: { date: string; userName: string; taskTitle: string; duration: number; description: string }[]): Promise<void> {
    await this.share(`${fileSafe(project.name)}_timesheet_${today()}.csv`, projectCsvText([
      { header: 'Date', key: 'date' }, { header: 'Team Member', key: 'userName' }, { header: 'Task Title', key: 'taskTitle' },
      { header: 'Duration (Minutes)', key: 'duration' }, { header: 'Hours', key: 'hours' }, { header: 'Notes', key: 'description' },
    ], entries.map((entry) => ({
      date: projectSpreadsheetText(entry.date), userName: projectSpreadsheetText(entry.userName), taskTitle: projectSpreadsheetText(entry.taskTitle),
      description: projectSpreadsheetText(entry.description), duration: String(entry.duration), hours: (entry.duration / 60).toFixed(2),
    }))), 'csv');
  }

  /**
   * The server's project report (project_report) as one CSV (lib/utils/projectReportCsv). canShare is the panel's check
   * that the report on screen is still the current one for this account, project, role and modules; once it fails the
   * share sheet never opens. The temporary file is removed after cancellation or failure straight away, and after a
   * share as described on the class.
   */
  public async exportReportToCsv(report: ProjectReport, nameOf: (uid: string) => string, canShare: () => boolean): Promise<TemporaryShareOutcome> {
    if (!canShare()) return 'canceled';
    const contents = projectCsvText(PROJECT_REPORT_CSV_COLUMNS, projectReportCsvRows(report, nameOf));
    return await this.share(`${fileSafe(report.project.name)}_report_${today()}.csv`, contents, 'csv', canShare);
  }

  /** Website exportProjectSummaryToPdf: the same summary page, shared as an HTML file to print or save as PDF. */
  public async exportProjectSummary(project: ProjectRecord, tasks: Task[], teamMembers: TeamMember[], milestones: Milestone[], canShare: () => boolean = () => true): Promise<void> {
    const names = this.memberNames(teamMembers);
    // Cancelled tasks are not work to do: they leave the total and the completion rate (Wave 2).
    const totalTasks = tasks.filter((task) => task.status !== 'cancelled').length;
    const completed = tasks.filter((task) => task.status === 'done').length;
    const inProgress = tasks.filter((task) => task.status === 'in-progress').length;
    const blocked = tasks.filter((task) => task.status === 'blocked').length;
    const todo = tasks.filter((task) => task.status === 'todo').length;
    const totalMinutes = tasks.reduce((sum, task) => sum + task.timeEntries.reduce((taskSum, entry) => taskSum + (entry.duration || 0), 0), 0);
    const percentDone = totalTasks > 0 ? Math.round((completed / totalTasks) * 100) : 0;
    const cell = 'padding:8px;border-bottom:1px solid #e5e7eb;';
    const taskRows = tasks.map((task) => `<tr><td style="${cell}">${escapeProjectHtml(task.title)}</td><td style="${cell}text-transform:capitalize">${escapeProjectHtml(task.status)}</td><td style="${cell}text-transform:capitalize">${escapeProjectHtml(task.priority)}</td><td style="${cell}">${escapeProjectHtml(this.assigneeNames(task, names))}</td><td style="${cell}">${task.dueDate ? escapeProjectHtml(task.dueDate) : '-'}</td></tr>`).join('');
    const milestoneRows = milestones.length > 0
      ? milestones.map((milestone) => `<tr><td style="${cell}font-weight:500">${escapeProjectHtml(milestone.name)}</td><td style="${cell}">${milestone.dueDate ? escapeProjectHtml(milestone.dueDate) : '-'}</td><td style="${cell}">${milestone.completed ? 'Completed' : 'In Progress'}</td></tr>`).join('')
      : `<tr><td colspan="3" style="${cell}color:#6b7280">No milestones yet.</td></tr>`;
    const stat = (value: string, label: string): string => `<div class="stat-box"><div class="stat-val">${value}</div><div class="stat-lbl">${label}</div></div>`;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeProjectHtml(project.name)} - Project Summary</title>
<style>body{font-family:-apple-system,Roboto,sans-serif;color:#111827;padding:20px;line-height:1.5}h1{font-size:22px;margin-bottom:4px;color:#03a84e}.meta{color:#6b7280;font-size:14px;margin-bottom:20px}.stats-grid{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:24px}.stat-box{flex:1;min-width:120px;border:1px solid #e5e7eb;border-radius:8px;padding:12px 16px;background:#f9fafb}.stat-val{font-size:20px;font-weight:bold}.stat-lbl{font-size:12px;color:#6b7280;text-transform:uppercase}table{width:100%;border-collapse:collapse;margin-top:12px;font-size:13px}th{text-align:left;padding:8px;background:#f3f4f6;border-bottom:2px solid #d1d5db;font-size:12px;text-transform:uppercase;color:#4b5563}h2{font-size:18px;margin-top:24px;border-bottom:1px solid #e5e7eb;padding-bottom:4px}</style></head>
<body><h1>${escapeProjectHtml(project.name)}</h1><div class="meta">Exported on ${new Date().toLocaleDateString()} | Plan: ${project.planTier === 'premium' ? 'Premium' : 'Free'}</div>
<p style="color:#4b5563">${escapeProjectHtml(project.description || 'No description provided.')}</p>
<div class="stats-grid">${stat(String(totalTasks), 'Total Tasks')}${stat(`${percentDone}%`, 'Completion Rate')}${stat(`${todo} / ${inProgress} / ${blocked} / ${completed}`, 'To Do / In Progress / Blocked / Done')}${stat(`${(totalMinutes / 60).toFixed(1)}h`, 'Time Logged')}</div>
<h2>Milestones</h2><table><thead><tr><th>Milestone</th><th>Due Date</th><th>Status</th></tr></thead><tbody>${milestoneRows}</tbody></table>
<h2>Tasks</h2><table><thead><tr><th>Task</th><th>Status</th><th>Priority</th><th>Assignees</th><th>Due Date</th></tr></thead><tbody>${taskRows}</tbody></table>
</body></html>`;
    await this.share(`${fileSafe(project.name)}_summary_${today()}.html`, html, 'html', canShare, `${project.name} summary`);
  }

  /** Writes the export to a private temporary folder, opens the share sheet if still allowed, then removes the folder (later on Android). */
  private async share(fileName: string, contents: string, kind: 'csv' | 'html', canShare: () => boolean = () => true, dialogTitle = `Export ${fileName}`): Promise<TemporaryShareOutcome> {
    return await shareTemporaryFile(DEVICE_FILES, {
      cacheDirectory: FileSystem.cacheDirectory, directoryId: await contentDraftService.newId(), fileName, contents, dialogTitle, canShare,
      deferCleanup: Platform.OS === 'android',
      ...(kind === 'csv' ? { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' } : { mimeType: 'text/html', UTI: 'public.html' }),
    }, shareCleanup);
  }
}

export const projectExportService = ProjectExportService.getInstance();
