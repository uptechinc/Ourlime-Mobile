import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { BarChart3, FileText, Table } from 'lucide-react-native';
import { toast } from 'sonner-native';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { usePageAccess } from '@/lib/contexts/PageAccessContext';
import { ProjectButton, ProjectProgressBar, ProjectSection, ProjectSheetRow } from '@/components/projectManagement/ProjectUiParts';
import { ProjectListRow, formatWhen, projectListStyle } from '@/components/projectManagement/ProjectFormParts';
import { formatCalendarDate, formatDuration } from '@/components/projectManagement/projectFormat';
import { projectOperationsService } from '@/lib/services/ProjectOperationsService';
import { projectExportService } from '@/lib/services/ProjectExportService';
import type { ProjectReport } from '@/lib/types/project';
import { PROJECT_REPORT_MESSAGES, projectReportFailureMessage } from '@/lib/utils/projectReportAccess';

type ProjectReportPanelProps = {
  projectId: string;
  nameOf: (uid: string) => string;
  /** Shares the tasks or a readable summary. */
  onExport: (kind: 'csv' | 'summary') => void;
};

const STATUS_WORDS: { [status: string]: string } = {
  draft: 'Draft', submitted: 'Waiting for review', accepted: 'Accepted', changes_requested: 'Changes requested',
  proposed: 'Waiting', approved: 'Approved', rejected: 'Rejected', withdrawn: 'Withdrawn', implemented: 'Implemented',
};

/**
 * The project report (website report page): progress, milestones, deliverables, risks and issues, change requests,
 * decisions and time totals, all worked out by the server from a bounded read. Share it as a CSV. No money in this
 * phase. Time follows the time log's privacy: owners and admins see team totals, everyone else their own.
 * In staff preview the report is read only (functions/src/ProjectReportService.ts): no CSV sharing, and preview
 * refusals (ended, not offered, not a member) are explained instead of a generic failure.
 */
export default function ProjectReportPanel({ projectId, nameOf, onExport }: ProjectReportPanelProps) {
  const { colors } = useAppTheme();
  const { getDecision } = usePageAccess();
  const isPreview = getDecision('/projectManagement').isDeveloperPreview;
  const previewRef = useRef(isPreview);
  useLayoutEffect(() => { previewRef.current = isPreview; }, [isPreview]);
  const [report, setReport] = useState<ProjectReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);
  const requestGeneration = useRef(0);
  const panelActive = useRef(false);
  const exportPending = useRef(false);

  const load = useCallback(async () => {
    const generation = ++requestGeneration.current;
    const isCurrent = () => panelActive.current && generation === requestGeneration.current;
    setReport(null);
    setLoading(true);
    setError('');
    try {
      const next = await projectOperationsService.report(projectId);
      if (isCurrent()) setReport(next);
    } catch (failure: unknown) {
      if (!isCurrent()) return;
      console.error('[ProjectReportPanel.load] Error:', failure);
      setError(projectReportFailureMessage(failure, isPreview));
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [isPreview, projectId]);
  useLayoutEffect(() => {
    panelActive.current = true;
    void load();
    return () => {
      panelActive.current = false;
      requestGeneration.current += 1;
    };
  }, [load]);

  const handleExport = async (): Promise<void> => {
    if (!report || isPreview || exportPending.current || !panelActive.current) return;
    exportPending.current = true;
    const generation = requestGeneration.current;
    const canShare = () => panelActive.current && !previewRef.current && generation === requestGeneration.current;
    setExporting(true);
    try {
      await projectExportService.exportReportToCsv(report, nameOf, canShare);
    } catch (failure: unknown) {
      if (canShare()) toast.error(failure instanceof Error ? failure.message : 'The CSV could not be shared.');
    } finally {
      exportPending.current = false;
      if (panelActive.current) setExporting(false);
    }
  };

  const muted = { color: colors.mutedText, fontSize: 13 } as const;
  return (
    <View style={{ gap: 12 }}>
      <ProjectSection title="Export" style={{ gap: 0 }}>
        <View style={{ marginHorizontal: -16 }}>
          <ProjectSheetRow label="Tasks (spreadsheet)" icon={<Table size={20} color={colors.icon} />} onPress={() => onExport('csv')} />
          <ProjectSheetRow label="Summary (text)" icon={<FileText size={20} color={colors.icon} />} onPress={() => onExport('summary')} />
          {isPreview ? null : <ProjectSheetRow label="Report (spreadsheet)" icon={<BarChart3 size={20} color={colors.icon} />} isDisabled={!report || loading || exporting} right={exporting ? <ActivityIndicator size="small" color={colors.accent} /> : undefined} onPress={() => void handleExport()} />}
        </View>
      </ProjectSection>
      {loading ? <ActivityIndicator color={colors.accent} accessibilityRole="progressbar" accessibilityLabel="Making the report" /> : null}
      {isPreview && report ? <Text style={muted}>{PROJECT_REPORT_MESSAGES.previewExports}</Text> : null}
      {error ? <View style={{ gap: 8 }}>
        <Text accessibilityRole="alert" style={{ color: colors.destructiveText, fontSize: 13 }}>{error}</Text>
        <ProjectButton variant="secondary" isCompact label="Try again" onPress={() => void load()} />
      </View> : null}
      {report ? <>
        {report.truncated.length ? <Text style={muted}>This report includes only the first records for {report.truncated.join(', ')}. Counts based on these records are partial.</Text> : null}
        <ProjectSection title={`Progress · ${report.project.progress}%`}>
          <ProjectProgressBar value={report.project.progress} accessibilityLabel="Project progress" />
          <Text style={muted}>{report.tasks.total} tasks: {report.tasks.todo} to do, {report.tasks.inProgress} in progress, {report.tasks.done} done.</Text>
          <Text style={muted}>{report.tasks.overdue} overdue · {report.tasks.waiting} waiting on other tasks · {report.tasks.conflicts} with date conflicts · {report.tasks.estimateHours} hours estimated</Text>
          {report.project.endDate ? <Text style={muted}>Target date {formatCalendarDate(report.project.endDate)}</Text> : null}
        </ProjectSection>

        <ProjectSection title={`Milestones (${report.milestones.length})`}>
          {report.milestones.length === 0 ? <Text style={muted}>No milestones.</Text> : <View style={projectListStyle(colors)}>
            {report.milestones.map((milestone, index) => <ProjectListRow key={milestone.id} isFirst={index === 0} title={milestone.name} detail={`${milestone.dueDate ? `Due ${formatCalendarDate(milestone.dueDate)}` : 'No date'} · ${milestone.doneCount} of ${milestone.taskCount} tasks done${milestone.completed ? ' · Complete' : ''}`} />)}
          </View>}
        </ProjectSection>

        {report.deliverables ? <ProjectSection title={`Deliverables (${report.deliverables.rows.length})`}>
          <Text style={muted}>{Object.entries(report.deliverables.counts).map(([status, count]) => `${count} ${(STATUS_WORDS[status] ?? status).toLowerCase()}`).join(' · ') || 'None yet.'}</Text>
          {report.deliverables.rows.length > 0 ? <View style={projectListStyle(colors)}>
            {report.deliverables.rows.map((row, index) => <ProjectListRow key={row.id} isFirst={index === 0} title={row.title} detail={`${STATUS_WORDS[row.status] ?? row.status} · version ${row.revision} · ${nameOf(row.ownerId)}${row.dueDate ? ` · due ${formatCalendarDate(row.dueDate)}` : ''}`} />)}
          </View> : null}
        </ProjectSection> : null}

        {report.registers ? <ProjectSection title="Risks, issues and changes">
          <Text style={muted}>{report.registers.risks.open} open risks · {report.registers.issues.open} open issues · {report.registers.decisions} decisions recorded</Text>
          <Text style={muted}>Change requests: {Object.entries(report.registers.changeRequests.counts).map(([status, count]) => `${count} ${(STATUS_WORDS[status] ?? status).toLowerCase()}`).join(' · ') || 'none'}</Text>
          {report.registers.risks.rows.slice(0, 10).map((risk) => <Text key={risk.id} style={{ color: colors.secondaryText, fontSize: 13 }}>Risk: {risk.title} ({risk.status}, likelihood {risk.likelihood}, impact {risk.impact})</Text>)}
          {report.registers.issues.rows.slice(0, 10).map((issue) => <Text key={issue.id} style={{ color: colors.secondaryText, fontSize: 13 }}>Issue: {issue.title} ({issue.status}, severity {issue.severity})</Text>)}
        </ProjectSection> : null}

        {report.time ? <ProjectSection title={`${report.time.scope === 'team' ? 'Team time' : 'Your time'} · ${formatDuration(report.time.totalMinutes)}`}>
          {report.time.scope === 'own' ? <Text style={muted}>Only your own time is shown. Owners and admins see team totals.</Text> : null}
          {report.time.byMember.map((member) => <Text key={member.userId} style={{ color: colors.secondaryText, fontSize: 13 }}>{nameOf(member.userId)}: {formatDuration(member.minutes)}</Text>)}
        </ProjectSection> : null}

        {report.outcome ? <ProjectSection title="Outcome">
          <Text style={{ color: colors.text, fontSize: 14, lineHeight: 20 }}>{report.outcome.summary || 'No summary was written.'}</Text>
          <Text style={muted}>{report.outcome.acceptedCount} accepted deliverables · recorded {formatWhen(report.outcome.recordedAt)}</Text>
        </ProjectSection> : null}
      </> : null}
    </View>
  );
}
