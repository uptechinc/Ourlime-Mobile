import { AdminApiService, AdminApiError } from './AdminApiService';
import { collection, doc, documentId, getCountFromServer, getDoc, getDocs, limit, orderBy, query, startAfter, where, Timestamp, type QueryConstraint } from 'firebase/firestore';
import { db } from '@/lib/firebaseConfig';
import type { PageResult } from '@/lib/types/serviceResults';
import { OPEN_REPORT_STATUSES } from './PendingApprovalsRules';
import { adminAccessService } from './AdminAccessService';
import { readActionTaken, readAuditLog, readEmailLog, readModerationHistory, readNotificationsSent } from '@/lib/helpers/reportHistory';
import type { ReportActionTaken, ReportHistory, ReportNotificationsSent } from '@/lib/types/reportHistory';

export type AdminReportStatus = 'pending' | 'under_review' | 'action_taken' | 'resolved' | 'dismissed' | 'escalated' | 'awaiting_info' | 'reopened' | 'appealed' | 'appeal_under_review' | 'other';
export type AdminReportFilter = AdminReportStatus | 'all' | 'waiting';
export type AdminModerationAction =
  | 'dismiss' | 'resolved_no_violation' | 'content_removed' | 'content_hidden' | 'content_restored'
  | 'warning_issued' | 'content_restricted' | 'commenting_disabled' | 'messaging_disabled'
  | 'posting_disabled' | 'jobs_posting_disabled' | 'jobs_applying_disabled' | 'account_suspended' | 'account_temp_banned' | 'account_perma_banned'
  | 'account_restricted' | 'profile_picture_removed' | 'username_removed' | 'bio_removed'
  | 'advertisement_removed' | 'escalated_senior_review' | 'requested_info' | 'referred_legal';
export type AdminModerationReport = {
  id: string;
  contentType: string;
  targetId: string;
  reportedUserId: string | null;
  reporterId: string;
  reporterName: string;
  reason: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: AdminReportStatus;
  createdAtMs: number;
  routePath: string | null;
  moderatorNotes: string;
  evidence: string[];
  contentUrl: string | null;
  parentContentId: string | null;
  communityId: string | null;
  chatId: string | null;
  targetSnapshot: Record<string, unknown> | null;
  conversationContext: unknown[];
  conversationParticipantIds: string[];
  actionTaken: ReportActionTaken | null;
  notificationsSent: ReportNotificationsSent | null;
};

type AdminModerationSource = {
  id?: unknown; contentType?: unknown; targetId?: unknown; reportedUserId?: unknown; reporterId?: unknown;
  reporterName?: unknown; reason?: unknown; description?: unknown; severity?: unknown; status?: unknown;
  createdAtMs?: unknown; createdAt?: unknown; routePath?: unknown; moderatorNotes?: unknown;
  evidence?: unknown; contentUrl?: unknown; parentContentId?: unknown; communityId?: unknown; chatId?: unknown;
  targetSnapshot?: unknown; conversationContext?: unknown; conversationParticipantIds?: unknown;
  actionTaken?: unknown; notificationsSent?: unknown;
};
const isModerationSource = (value: unknown): value is AdminModerationSource => typeof value === 'object' && value !== null && !Array.isArray(value);
const readString = (value: unknown): string => typeof value === 'string' ? value : '';

export class AdminModerationService {
  private static instance: AdminModerationService;
  private readonly apiService = AdminApiService.getInstance();
  private constructor() {}
  public static getInstance(): AdminModerationService { if (!AdminModerationService.instance) AdminModerationService.instance = new AdminModerationService(); return AdminModerationService.instance; }

  public async fetchReports(): Promise<AdminModerationReport[]> {
    try {
      return await this.fetchReportsFromFirestore();
    } catch (firestoreError: unknown) {
      console.warn('[AdminModerationService] Firestore reports unavailable; trying the secure API.', firestoreError);
      const response = await this.apiService.request<{ success: boolean; data?: unknown[]; error?: string }>('/api/moderation/reports', { timeoutMs: 18_000 });
      if (!response.success) throw new Error(response.error || 'Failed to load reports');
      return this.normalizeReports(response.data ?? []);
    }
  }

  public async fetchReportPage(status: AdminReportFilter = 'waiting', cursor?: string | null): Promise<PageResult<AdminModerationReport>> {
    await adminAccessService.requireReviewer();
    try {
      const constraints: QueryConstraint[] = [orderBy(documentId())];
      if (status === 'waiting') constraints.push(where('status', 'in', [...OPEN_REPORT_STATUSES]));
      else if (status !== 'all' && status !== 'other') constraints.push(where('status', '==', status));
      if (cursor) constraints.push(startAfter(cursor));
      constraints.push(limit(51));
      const snapshot = await getDocs(query(collection(db, 'reports'), ...constraints));
      const documents = snapshot.docs.slice(0, 50);
      return { items: this.normalizeReports(documents.map(document => ({ ...document.data(), id: document.id }))), hasMore: snapshot.size > 50, nextCursor: snapshot.size > 50 ? documents.at(-1)?.id ?? null : null };
    } catch (error: unknown) {
      console.warn('[AdminModerationService.fetchReportPage] Error:', error);
      const params = new URLSearchParams({ page: '1', status });
      if (cursor) params.set('cursor', cursor);
      const response = await this.apiService.request<{ success: boolean; data?: unknown[]; error?: string; pagination?: { hasMore: boolean; nextCursor: string | null } }>('/api/moderation/reports?' + params.toString());
      if (!response.success || !response.pagination) throw new Error(response.error || 'Report pagination is unavailable');
      return { items: this.normalizeReports(response.data ?? []), hasMore: response.pagination.hasMore, nextCursor: response.pagination.nextCursor };
    }
  }

  public async takeAction(reportId: string, action: AdminModerationAction, reason: string, durationMs?: number): Promise<void> {
    try {
      const response = await this.apiService.request<{ success: boolean; error?: string }>(`/api/moderation/reports/${encodeURIComponent(reportId)}/action`, { method: 'POST', body: { action, reason, duration: durationMs, durationLabel: durationMs ? `${Math.round(durationMs / 86_400_000)} days` : undefined } });
      if (!response.success) throw new Error(response.error || 'Moderation action failed');
    } catch (error: unknown) {
      if (error instanceof AdminApiError && error.code === 'REQUEST_TIMEOUT') {
        throw new Error('Moderation actions require the secure Ourlime server, which is currently unavailable.');
      }
      throw error;
    }
  }

  /** Reads the one report directly, so reports older than the newest 100 in the list still open. */
  public async fetchReport(reportId: string): Promise<AdminModerationReport> {
    await adminAccessService.requireReviewer();
    const snapshot = await getDoc(doc(db, 'reports', reportId));
    if (!snapshot.exists()) throw new Error('Moderation report not found');
    const [report] = this.normalizeReports([{ ...snapshot.data(), id: snapshot.id }]);
    if (!report) throw new Error('Moderation report not found');
    return report;
  }

  /**
   * The member's record and this report's logs. Only administrators may read them, and each part is read on its own,
   * so one that cannot be read comes back as null and the rest still shows.
   */
  public async fetchReportHistory(reportId: string, reportedUserId: string | null): Promise<ReportHistory> {
    const read = async (name: string, field: string, value: string) => {
      try {
        const snapshot = await getDocs(query(collection(db, name), where(field, '==', value)));
        return snapshot.docs.map((document) => ({ id: document.id, data: document.data() }));
      } catch (error: unknown) {
        console.error('[AdminModerationService.fetchReportHistory] Error:', name, error instanceof Error ? error.message : error);
        return null;
      }
    };
    const [reportCount, moderationHistory, auditLog, emailLog] = await Promise.all([
      reportedUserId
        ? getCountFromServer(query(collection(db, 'reports'), where('reportedUserId', '==', reportedUserId))).then((result) => result.data().count).catch(() => null)
        : null,
      reportedUserId ? read('moderationHistory', 'userId', reportedUserId) : null,
      read('moderationAuditLog', 'reportId', reportId),
      read('emailDeliveryLog', 'reportId', reportId),
    ]);
    return {
      reportCount,
      moderationHistory: moderationHistory && readModerationHistory(moderationHistory),
      auditLog: auditLog && readAuditLog(auditLog),
      emailLog: emailLog && readEmailLog(emailLog),
    };
  }

  public async deleteReport(reportId: string): Promise<void> {
    try {
      const response = await this.apiService.request<{ success?: boolean; error?: string } | null>(`/api/moderation/reports/${encodeURIComponent(reportId)}`, { method: 'DELETE' });
      if (response?.success === false) throw new Error(response.error || 'The report could not be deleted.');
    } catch (error: unknown) {
      if (error instanceof AdminApiError && error.code === 'REQUEST_TIMEOUT') throw new Error('Deleting a report requires the secure Ourlime server, which is currently unavailable.');
      throw error;
    }
  }

  private async fetchReportsFromFirestore(): Promise<AdminModerationReport[]> {
    await adminAccessService.requireReviewer();
    const reportsCollection = collection(db, 'reports');
    const orderedSnapshot = await getDocs(query(reportsCollection, orderBy('createdAt', 'desc'), limit(100))).catch(() => null);
    const snapshot = orderedSnapshot ?? await getDocs(query(reportsCollection, limit(100)));
    return this.normalizeReports(snapshot.docs.map((document) => ({ ...document.data(), id: document.id })));
  }

  private normalizeReports(values: unknown[]): AdminModerationReport[] {
    return values.flatMap((value): AdminModerationReport[] => {
      if (!isModerationSource(value)) return [];
      const id = readString(value.id);
      if (!id) return [];
      const severityValue = readString(value.severity);
      const severity: AdminModerationReport['severity'] = severityValue === 'low' || severityValue === 'high' || severityValue === 'critical' ? severityValue : 'medium';
      const statusValue = readString(value.status);
      const status: AdminReportStatus = statusValue === 'pending' || statusValue === 'under_review' || statusValue === 'action_taken' || statusValue === 'resolved' || statusValue === 'dismissed' || statusValue === 'escalated' || statusValue === 'awaiting_info' || statusValue === 'reopened' || statusValue === 'appealed' || statusValue === 'appeal_under_review' ? statusValue : 'other';
      const createdAtMs = typeof value.createdAtMs === 'number'
        ? value.createdAtMs
        : value.createdAt instanceof Timestamp ? value.createdAt.toMillis() : 0;
      const evidence = Array.isArray(value.evidence)
        ? value.evidence.filter((item): item is string => typeof item === 'string')
        : [];
      const targetSnapshot = typeof value.targetSnapshot === 'object' && value.targetSnapshot !== null && !Array.isArray(value.targetSnapshot)
        ? (value.targetSnapshot as Record<string, unknown>)
        : null;
      const conversationContext = Array.isArray(value.conversationContext) ? value.conversationContext : [];
      const conversationParticipantIds = Array.isArray(value.conversationParticipantIds)
        ? value.conversationParticipantIds.filter((item): item is string => typeof item === 'string')
        : [];
      return [{
        id,
        contentType: readString(value.contentType),
        targetId: readString(value.targetId),
        reportedUserId: readString(value.reportedUserId) || null,
        reporterId: readString(value.reporterId),
        reporterName: readString(value.reporterName) || 'Ourlime user',
        reason: readString(value.reason) || 'Unspecified',
        description: readString(value.description),
        severity,
        status,
        createdAtMs,
        routePath: readString(value.routePath) || null,
        moderatorNotes: readString(value.moderatorNotes),
        evidence,
        contentUrl: readString(value.contentUrl) || null,
        parentContentId: readString(value.parentContentId) || null,
        communityId: readString(value.communityId) || null,
        chatId: readString(value.chatId) || null,
        targetSnapshot,
        conversationContext,
        conversationParticipantIds,
        actionTaken: readActionTaken(value.actionTaken),
        notificationsSent: readNotificationsSent(value.notificationsSent),
      }];
    });
  }
}
