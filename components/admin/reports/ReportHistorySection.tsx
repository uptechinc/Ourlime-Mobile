import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import AdminButton from '@/components/admin/AdminButton';
import AdminSection from '@/components/admin/AdminSection';
import AdminStatusPill from '@/components/admin/AdminStatusPill';
import { radius, space, type } from '@/lib/admin/adminTokens';
import { useAppTheme } from '@/lib/contexts/ThemeContext';
import { AdminModerationService, type AdminModerationReport } from '@/lib/services/AdminModerationService';
import type { ReportHistory, ReportLogLine } from '@/lib/types/reportHistory';

const moderationService = AdminModerationService.getInstance();

type ReportHistorySectionProps = {
	report: AdminModerationReport;
	/** The screen's name for an action id, e.g. "Issue warning". */
	actionLabel: (action: string) => string;
};

const formatMoment = (timeMs: number): string => (timeMs ? new Date(timeMs).toLocaleString() : 'Date not recorded');

/** Earlier actions, the decision on this report, and who was told. The logs are readable by administrators only. */
function HistoryBody({ report, actionLabel }: ReportHistorySectionProps) {
	const { colors } = useAppTheme();
	const [history, setHistory] = useState<ReportHistory | null>(null);
	const [loading, setLoading] = useState(true);
	const requestRef = useRef(0);
	const { id: reportId, reportedUserId } = report;

	const load = useCallback(async () => {
		const requestId = ++requestRef.current;
		setLoading(true);
		const loaded = await moderationService.fetchReportHistory(reportId, reportedUserId);
		if (requestRef.current !== requestId) return;
		setHistory(loaded);
		setLoading(false);
	}, [reportId, reportedUserId]);

	// The report object is replaced after a decision, which reloads the logs too.
	useEffect(() => {
		void load();
	}, [load, report]);

	const renderLog = (title: string, lines: ReportLogLine[], emptyText: string) => (
		<View style={{ gap: space.xs }}>
			<Text style={[type.label, { color: colors.mutedText }]}>{title}</Text>
			{lines.length === 0 ? <Text style={[type.body, { color: colors.mutedText }]}>{emptyText}</Text> : null}
			{lines.map((line) => (
				<View key={line.id}>
					<Text selectable style={[type.body, { color: colors.text }]}>{line.text}</Text>
					<Text style={[type.meta, { color: colors.mutedText }]}>{formatMoment(line.atMs)}</Text>
				</View>
			))}
		</View>
	);

	const { actionTaken, notificationsSent } = report;
	const isPartMissing = history !== null && (history.auditLog === null || history.emailLog === null || (Boolean(reportedUserId) && (history.moderationHistory === null || history.reportCount === null)));
	return (
		<View style={{ gap: space.lg }}>
			{actionTaken ? (
				<View style={{ gap: space.xs, padding: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.control }}>
					<Text style={[type.label, { color: colors.mutedText }]}>Action taken</Text>
					<Text style={[type.bodyStrong, { color: colors.text }]}>{actionLabel(actionTaken.action)}</Text>
					{actionTaken.reason ? <Text selectable style={[type.body, { color: colors.text }]}>{actionTaken.reason}</Text> : null}
					{actionTaken.durationLabel || actionTaken.expiresAtMs ? (
						<Text style={[type.body, { color: colors.warningText }]}>
							{[actionTaken.durationLabel, actionTaken.expiresAtMs ? `ends ${formatMoment(actionTaken.expiresAtMs)}` : ''].filter(Boolean).join(', ')}
						</Text>
					) : null}
					<Text style={[type.meta, { color: colors.mutedText }]}>{[formatMoment(actionTaken.takenAtMs), actionTaken.moderatorId ? `by ${actionTaken.moderatorId}` : ''].filter(Boolean).join(' ')}</Text>
				</View>
			) : (
				<Text style={[type.body, { color: colors.mutedText }]}>No action has been taken on this report yet.</Text>
			)}
			{notificationsSent ? (
				<View style={{ gap: space.sm }}>
					<Text style={[type.label, { color: colors.mutedText }]}>Who was told</Text>
					<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
						<AdminStatusPill label={`Reporter in app: ${notificationsSent.inApp.reporter ? 'yes' : 'no'}`} tone={notificationsSent.inApp.reporter ? 'positive' : 'neutral'} />
						<AdminStatusPill label={`Owner in app: ${notificationsSent.inApp.contentOwner ? 'yes' : 'no'}`} tone={notificationsSent.inApp.contentOwner ? 'positive' : 'neutral'} />
						<AdminStatusPill label={`Reporter email: ${notificationsSent.email.reporter ? 'yes' : 'no'}`} tone={notificationsSent.email.reporter ? 'positive' : 'danger'} />
						<AdminStatusPill label={`Owner email: ${notificationsSent.email.contentOwner ? 'yes' : 'no'}`} tone={notificationsSent.email.contentOwner ? 'positive' : 'danger'} />
					</View>
				</View>
			) : null}
			{loading && !history ? <ActivityIndicator color={colors.accent} accessibilityLabel="Loading history" /> : null}
			{history ? (
				<>
					{reportedUserId && history.reportCount !== null ? (
						<AdminStatusPill label={`${history.reportCount} ${history.reportCount === 1 ? 'report' : 'reports'} against this member`} tone={history.reportCount > 1 ? 'pending' : 'neutral'} />
					) : null}
					{history.moderationHistory ? (
						<View style={{ gap: space.sm }}>
							<Text style={[type.label, { color: colors.mutedText }]}>Actions against this member ({history.moderationHistory.length})</Text>
							{history.moderationHistory.length === 0 ? <Text style={[type.body, { color: colors.mutedText }]}>None so far.</Text> : null}
							{history.moderationHistory.map((item) => (
								<View key={item.id} style={{ gap: 2, paddingLeft: space.md, borderLeftWidth: 3, borderLeftColor: colors.destructiveBorder }}>
									<Text style={[type.bodyStrong, { color: colors.text }]}>{actionLabel(item.action)}</Text>
									{item.reason ? <Text style={[type.body, { color: colors.secondaryText }]}>{item.reason}</Text> : null}
									<Text style={[type.meta, { color: colors.mutedText }]}>{formatMoment(item.createdAtMs)}</Text>
									{item.expiresAtMs ? <Text style={[type.meta, { color: colors.warningText }]}>Ends {formatMoment(item.expiresAtMs)}</Text> : null}
								</View>
							))}
						</View>
					) : null}
					{history.emailLog ? renderLog('Email delivery', history.emailLog, 'No emails were sent for this report.') : null}
					{history.auditLog ? renderLog('Audit log', history.auditLog, 'Nothing recorded yet.') : null}
					{isPartMissing ? (
						<View style={{ gap: space.sm }}>
							<Text style={[type.body, { color: colors.mutedText }]}>Some history could not be loaded. Only administrators can read all of it.</Text>
							<AdminButton label="Try again" icon="refresh-cw" busy={loading} onPress={() => void load()} style={{ alignSelf: 'flex-start' }} />
						</View>
					) : null}
				</>
			) : null}
		</View>
	);
}

/** Collapsed by default; the records load when it opens. */
export default function ReportHistorySection(props: ReportHistorySectionProps) {
	return (
		<AdminSection title="History" description="Decisions, notices and the audit log" collapsible={{ initiallyOpen: false }}>
			<HistoryBody {...props} />
		</AdminSection>
	);
}
