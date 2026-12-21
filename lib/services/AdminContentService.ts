import { doc, getDoc, setDoc, updateDoc, collection, query, where, getDocs, serverTimestamp, limit, orderBy, documentId } from 'firebase/firestore';
import { limeMediaLinkService } from '@/lib/services/LimeMediaLinkService';
import { auth, db } from '@/lib/firebaseConfig';
import { AdminApiService } from '@/lib/services/AdminApiService';
import { adminAccessService } from '@/lib/services/AdminAccessService';
import { DiagnosticLogService } from '@/lib/services/DiagnosticLogService';
import { isServerUnreachableError, planAppealFallback } from '@/lib/services/AdminAppealRules';
import type {
  AdminDeleteContentRequest,
  AdminRestoreContentRequest,
  SubmitAppealRequest,
  ContentAppealRecord,
  UserDeletedPostRecord,
  AdminUserContentFilter,
  AdminUserContentPage,
  AdminUserContentRecord,
  BulkDeletionItem,
  BulkDeletionResult,
  DeletableContentType,
  DeletedContentRecord,
  PredefinedDeletionCategory,
} from '@/lib/types/adminContent';
import type { ModerationDeliveryResult } from '@/lib/types/moderationDelivery';

export type AdminContentMutationResult = {
  success: boolean;
  error?: string;
  correlationId?: string;
  delivery?: ModerationDeliveryResult;
};

type UnknownRecord = { [key: string]: unknown };
type UserContentSource = 'feedPosts' | 'reels';
type UserContentDocument = {
  source: UserContentSource;
  id: string;
  data: UnknownRecord;
};

const USER_CONTENT_SOURCES: UserContentSource[] = ['feedPosts', 'reels'];
export const DELETABLE_CONTENT_TYPES: readonly DeletableContentType[] = ['post', 'comment', 'product', 'blog', 'project', 'community', 'lime'];
const isRecord = (value: unknown): value is UnknownRecord => typeof value === 'object' && value !== null && !Array.isArray(value);
const readString = (value: unknown): string => typeof value === 'string' ? value : '';
const readTimestampMs = (value: unknown): number => {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string' || typeof value === 'number') {
    const parsed = new Date(value).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (!isRecord(value)) return 0;
  if (typeof value.toDate === 'function') {
    const converted = value.toDate();
    return converted instanceof Date ? converted.getTime() : 0;
  }
  const seconds = typeof value.seconds === 'number'
    ? value.seconds
    : typeof value._seconds === 'number'
      ? value._seconds
      : 0;
  return seconds * 1_000;
};
const readTimestampIso = (value: unknown): string | null => {
  const milliseconds = readTimestampMs(value);
  return milliseconds > 0 ? new Date(milliseconds).toISOString() : null;
};
const isAdminDeletedContent = (value: UnknownRecord): boolean => (
  (value.isDeleted === true || value.status === 'deleted')
  && (value.deletedByAdmin === true || value.deletionSource === 'admin_moderation')
);

export class AdminContentService {
  private static instance: AdminContentService;
  private readonly apiService = AdminApiService.getInstance();
  private readonly logger = DiagnosticLogService.getInstance();

  private constructor() {}

  public static getInstance(): AdminContentService {
    if (!AdminContentService.instance) {
      AdminContentService.instance = new AdminContentService();
    }
    return AdminContentService.instance;
  }

  public async deleteContent(params: AdminDeleteContentRequest): Promise<AdminContentMutationResult> {
    await adminAccessService.requireAdmin();
    const correlationId = this.createCorrelationId();
    this.logger.info('AdminContentService', 'delete:start', { correlationId, contentId: params.contentId, contentType: params.contentType });
    const response = await this.apiService.request<AdminContentMutationResult>(
      '/api/admin/content/delete',
      { method: 'POST', body: params, headers: { 'X-Ourlime-Correlation-Id': correlationId }, timeoutMs: 45_000 },
    );
    this.logDelivery('delete', response.delivery, correlationId);
    return response.success
      ? { ...response, success: true, correlationId }
      : { success: false, error: response.error || 'Failed to delete content.' };
  }

  public async restoreContent(params: AdminRestoreContentRequest): Promise<AdminContentMutationResult> {
    await adminAccessService.requireAdmin();
    const correlationId = this.createCorrelationId();
    this.logger.info('AdminContentService', 'restore:start', { correlationId, contentId: params.contentId, contentType: params.contentType });
    const response = await this.apiService.request<AdminContentMutationResult>(
      '/api/admin/content/restore',
      { method: 'POST', body: params, headers: { 'X-Ourlime-Correlation-Id': correlationId }, timeoutMs: 45_000 },
    );
    this.logDelivery('restore', response.delivery, correlationId);
    return response.success
      ? { ...response, success: true, correlationId }
      : { success: false, error: response.error || 'Failed to restore content.' };
  }

  public async retryDelivery(eventId: string): Promise<ModerationDeliveryResult> {
    const response = await this.apiService.request<{ success: boolean; delivery: ModerationDeliveryResult; error?: string }>(
      `/api/admin/moderation-delivery/${encodeURIComponent(eventId)}/retry`,
      { method: 'POST', timeoutMs: 18_000 },
    );
    if (!response.success) throw new Error(response.error || 'Unable to retry email delivery.');
    return response.delivery;
  }

  private createCorrelationId(): string {
    return `mobile-content-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  private logDelivery(action: 'delete' | 'restore', delivery: ModerationDeliveryResult | undefined, correlationId: string): void {
    this.logger.info('AdminContentService', `${action}:delivery`, {
      correlationId,
      notificationStatus: delivery?.notificationStatus ?? 'not_reported',
      emailStatus: delivery?.emailStatus ?? 'not_reported',
      emailAttemptCount: delivery?.emailAttemptCount ?? 0,
      errorCode: delivery?.errorCode ?? null,
    });
  }

  public async submitAppeal(submission: SubmitAppealRequest): Promise<{ success: boolean; appealId?: string; error?: string }> {
    const user = auth.currentUser;
    if (!user) return { success: false, error: 'Authentication required' };

    try {
      const response = await this.apiService.request<{ success: boolean; appealId?: string; error?: string }>(
        '/api/appeals',
        {
          method: 'POST',
          body: submission,
        }
      );
      if (response?.success) return response;
    } catch {
      // Fallback to Firestore
    }

    const appealRef = doc(collection(db, 'contentAppeals'));
    await setDoc(appealRef, {
      id: appealRef.id,
      contentId: submission.contentId,
      contentType: submission.contentType,
      authorId: user.uid,
      authorEmail: user.email || '',
      deletionReason: submission.deletionReason,
      appealReason: submission.appealReason,
      status: 'pending',
      createdAt: serverTimestamp(),
    });

    return { success: true, appealId: appealRef.id };
  }

  public async getUserContent(
    userId: string,
    filter: AdminUserContentFilter = 'all',
    cursor?: string | null,
    requestedPageSize = 20,
  ): Promise<AdminUserContentPage> {
    await adminAccessService.requireAdmin();
    const pageSize = Math.min(Math.max(Math.trunc(requestedPageSize) || 20, 1), 50);
    if (!cursor?.startsWith('fallback:')) {
      try {
        const search = new URLSearchParams({ filter, limit: String(pageSize) });
        if (cursor) search.set('cursor', cursor);
        const response = await this.apiService.request<{
          success: boolean;
          data?: AdminUserContentPage;
          error?: string;
        }>(`/api/admin/users/${encodeURIComponent(userId)}/posts?${search.toString()}`, {
          method: 'GET',
          timeoutMs: 18_000,
        });
        if (response.success && response.data) return response.data;
        throw new Error(response.error || 'Unable to load user content.');
      } catch (error: unknown) {
        this.logger.warn('AdminContentService', 'user-content:api-fallback', {
          userId,
          message: error instanceof Error ? error.message : 'Unknown API error',
        });
      }
    }
    return this.getUserContentFromFirestore(userId, filter, cursor, pageSize);
  }

  private async getUserContentFromFirestore(
    userId: string,
    filter: AdminUserContentFilter,
    cursor: string | null | undefined,
    pageSize: number,
  ): Promise<AdminUserContentPage> {
    const snapshots = await Promise.all(USER_CONTENT_SOURCES.map(async (source) => ({
      source,
      snapshot: await getDocs(query(
        collection(db, source),
        where('userId', '==', userId),
        limit(200),
      )),
    })));
    const documents: UserContentDocument[] = snapshots
      .flatMap(({ source, snapshot }) => snapshot.docs.map((contentDocument): UserContentDocument => ({
        source,
        id: contentDocument.id,
        data: isRecord(contentDocument.data()) ? contentDocument.data() : {},
      })))
      .sort((left, right) => readTimestampMs(right.data.createdAt) - readTimestampMs(left.data.createdAt)
        || right.id.localeCompare(left.id));
    const feedPostIds = documents
      .filter((contentDocument) => contentDocument.source === 'feedPosts')
      .map((contentDocument) => contentDocument.id);
    const feedMediaByPostId = new Map<string, AdminUserContentRecord['mediaPreviews']>();
    for (let offset = 0; offset < feedPostIds.length; offset += 30) {
      const idChunk = feedPostIds.slice(offset, offset + 30);
      if (idChunk.length === 0) continue;
      const mediaSnapshot = await getDocs(query(
        collection(db, 'feedsPostSummary'),
        where('feedsPostId', 'in', idChunk),
      ));
      mediaSnapshot.docs.forEach((mediaDocument) => {
        const mediaData: unknown = mediaDocument.data();
        if (!isRecord(mediaData)) return;
        const postId = readString(mediaData.feedsPostId);
        const mediaUrl = readString(mediaData.typeUrl);
        if (!postId || !mediaUrl) return;
        const rawType = readString(mediaData.type).toLowerCase();
        const mediaType = rawType.includes('image')
          ? 'image'
          : rawType.includes('video')
            ? 'video'
            : 'media';
        const existingMedia = feedMediaByPostId.get(postId) ?? [];
        if (existingMedia.some((entry) => entry.url === mediaUrl)) return;
        feedMediaByPostId.set(postId, [...existingMedia, {
          id: mediaDocument.id,
          url: mediaUrl,
          type: mediaType,
          thumbnailUrl: readString(mediaData.thumbnailUrl) || readString(mediaData.previewUrl) || null,
        }]);
      });
    }

    // Limes audit: staff see a Lime through 10-minute signed links, never the stored long-lived ones.
    const limeLinks = await limeMediaLinkService.linksFor(documents.filter((item) => item.source === 'reels').map((item) => item.id));
    const records = documents.map((contentDocument): AdminUserContentRecord => {
      const value = contentDocument.data;
      const nestedMedia = isRecord(value.media) ? value.media : {};
      const feedMedia = feedMediaByPostId.get(contentDocument.id) ?? [];
      const limeLink = limeLinks.get(contentDocument.id);
      const limeThumbnail = limeLink?.thumbnailUrl || readString(value.thumbnailUrl) || readString(nestedMedia.thumbnailUrl);
      const limeVideo = limeLink?.videoUrl || readString(nestedMedia.typeUrl);
      const mediaPreviews: AdminUserContentRecord['mediaPreviews'] = contentDocument.source === 'reels'
        ? limeVideo
          ? [{ id: `${contentDocument.id}:video`, url: limeVideo, type: 'video', thumbnailUrl: limeThumbnail || null }]
          : limeThumbnail
            ? [{ id: `${contentDocument.id}:thumbnail`, url: limeThumbnail, type: 'image', thumbnailUrl: null }]
            : []
        : feedMedia;
      const primaryMedia = mediaPreviews[0] ?? null;
      return {
        id: contentDocument.id,
        authorId: readString(value.userId) || userId,
        contentType: contentDocument.source === 'reels' ? 'lime' : 'post',
        caption: readString(value.caption) || readString(value.title),
        description: readString(value.description) || readString(value.content),
        visibility: readString(value.visibility) || 'public',
        createdAt: readTimestampIso(value.createdAt),
        mediaPreviewUrl: primaryMedia?.thumbnailUrl ?? primaryMedia?.url ?? null,
        mediaPreviewType: primaryMedia?.thumbnailUrl ? 'image' : primaryMedia?.type ?? null,
        mediaPreviews,
        isDeleted: value.isDeleted === true || value.status === 'deleted',
        deletedByAdmin: isAdminDeletedContent(value),
        deletedAt: readTimestampIso(value.deletedAt),
        adminId: readString(value.adminId) || readString(value.deletedBy) || null,
        adminName: readString(value.adminName) || readString(value.deletedByName) || null,
        deletionReason: readString(value.deletionReason) || null,
        deletionCategory: readString(value.deletionCategory) || null,
        deletionNotes: readString(value.deletionNotes) || null,
        deletionAuditId: readString(value.deletionAuditId) || null,
      };
    }).filter((contentRecord) => {
      if (filter === 'deleted_by_admin') return contentRecord.deletedByAdmin;
      if (filter === 'active') return !contentRecord.isDeleted;
      return true;
    });
    const requestedOffset = cursor?.startsWith('fallback:')
      ? Number(cursor.slice('fallback:'.length))
      : 0;
    const offset = Number.isFinite(requestedOffset) && requestedOffset > 0 ? Math.trunc(requestedOffset) : 0;
    const items = records.slice(offset, offset + pageSize);
    const nextOffset = offset + items.length;
    const hasMore = nextOffset < records.length;
    this.logger.success('AdminContentService', 'user-content:firestore', {
      userId,
      filter,
      resultCount: items.length,
      hasMore,
    });
    return {
      items,
      pageSize,
      hasMore,
      nextCursor: hasMore ? `fallback:${nextOffset}` : null,
    };
  }

  public async getUserDeletedPosts(userId: string): Promise<UserDeletedPostRecord[]> {
    await adminAccessService.requireAdmin();

    try {
      const response = await this.apiService.request<{ success: boolean; data: UserDeletedPostRecord[] }>(
        `/api/admin/users/${userId}/deleted-posts`,
        {
          method: 'GET',
        }
      );
      if (response?.success && Array.isArray(response.data)) return response.data;
    } catch {
      // Fallback to Firestore
    }

    const q = query(
      collection(db, 'feedPosts'),
      where('userId', '==', userId),
      where('isDeleted', '==', true)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        caption: data.caption || data.title || '',
        userId: data.userId || '',
        deletedAt: data.deletedAt?.toDate ? data.deletedAt.toDate().toISOString() : String(data.deletedAt || ''),
        deletedByName: data.deletedByName || 'Admin',
        deletionReason: data.deletionReason || 'Policy Violation',
        deletionCategory: data.deletionCategory || 'custom',
        imageUrl: data.imageUrl || data.image || '',
        images: data.images || [],
        mediaUrls: data.mediaUrls || [],
        type: data.type || 'post',
      };
    });
  }

  /**
   * The website's "All Deleted Content" list: the newest moderationAuditLog action per item, kept when it is a delete,
   * with each author's account status. Administrators can read moderationAuditLog and users directly.
   */
  public async getDeletedContent(): Promise<DeletedContentRecord[]> {
    await adminAccessService.requireAdmin();
    const snapshot = await getDocs(query(collection(db, 'moderationAuditLog'), orderBy('timestamp', 'desc'), limit(500)));
    const resolvedKeys = new Set<string>();
    const records: DeletedContentRecord[] = [];
    snapshot.docs.forEach((entry) => {
      const data = entry.data();
      const contentType = readString(data.contentType);
      const contentId = readString(data.contentId);
      if (!DELETABLE_CONTENT_TYPES.includes(contentType as DeletableContentType) || !contentId) return;
      const key = `${contentType}:${contentId}`;
      if (resolvedKeys.has(key)) return;
      if (data.action !== 'delete' && data.action !== 'restore') return;
      resolvedKeys.add(key);
      if (data.action === 'restore') return;
      records.push({
        id: entry.id,
        contentId,
        contentType: contentType as DeletableContentType,
        contentTitle: readString(data.contentTitle) || 'Untitled content',
        authorId: readString(data.contentAuthorId),
        adminName: readString(data.adminName) || 'Administrator',
        reason: readString(data.reason) || 'No reason recorded',
        category: readString(data.category) || 'custom',
        deletedAt: readTimestampIso(data.timestamp),
        authorStatus: 'unknown',
        isAuthorBanned: false,
      });
    });

    const authorIds = [...new Set(records.map((record) => record.authorId).filter(Boolean))];
    const statusById = new Map<string, string>();
    for (let start = 0; start < authorIds.length; start += 30) {
      const batchIds = authorIds.slice(start, start + 30);
      try {
        const authors = await getDocs(query(collection(db, 'users'), where(documentId(), 'in', batchIds)));
        authors.docs.forEach((author) => {
          const value = author.data();
          const status = typeof value.accountStatus === 'string' ? value.accountStatus.toLowerCase() : value.isBanned === true ? 'banned' : 'active';
          statusById.set(author.id, status);
        });
      } catch (error: unknown) {
        console.error('[AdminContentService.getDeletedContent] Error:', error instanceof Error ? error.message : 'Author lookup failed');
      }
    }
    return records.map((record) => {
      const authorStatus = statusById.get(record.authorId) || 'unknown';
      return { ...record, authorStatus, isAuthorBanned: authorStatus === 'banned' };
    });
  }

  /**
   * The website's bulk deletion: every item gets the same mandatory reason, its own notification and audit entry.
   * Runs the admin content delete route once per item and reports the ones that failed.
   */
  public async bulkDeleteContent(items: BulkDeletionItem[], category: PredefinedDeletionCategory, customReason?: string): Promise<BulkDeletionResult> {
    await adminAccessService.requireAdmin();
    if (items.length === 0) throw new Error('Missing items array or category.');
    if (category === 'custom' && !customReason?.trim()) throw new Error('Invalid content item or deletion reason.');
    const failed: BulkDeletionResult['failed'] = [];
    let affectedCount = 0;
    for (const item of items) {
      try {
        const result = await this.deleteContent({ contentType: item.contentType, contentId: item.contentId, category, ...(category === 'custom' ? { customReason: customReason?.trim() } : {}) });
        if (result.success) affectedCount += 1;
        else failed.push({ contentId: item.contentId, error: result.error || 'Failed to delete content.' });
      } catch (error: unknown) {
        failed.push({ contentId: item.contentId, error: error instanceof Error ? error.message : 'Failed to delete content.' });
      }
    }
    return { affectedCount, failed };
  }

  public async getPendingAppeals(): Promise<ContentAppealRecord[]> {
    await adminAccessService.requireAdmin();

    try {
      const response = await this.apiService.request<{ success: boolean; data: ContentAppealRecord[] }>(
        '/api/admin/appeals',
        {
          method: 'GET',
        }
      );
      if (response?.success && Array.isArray(response.data)) return response.data;
    } catch {
      // Fallback
    }

    const q = query(
      collection(db, 'contentAppeals'),
      where('status', '==', 'pending'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        contentId: data.contentId || '',
        contentType: data.contentType || 'post',
        authorId: data.authorId || '',
        authorEmail: data.authorEmail || '',
        authorName: data.authorName || 'User',
        deletionReason: data.deletionReason || '',
        appealReason: data.appealReason || '',
        status: data.status || 'pending',
        createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : String(data.createdAt || ''),
      };
    });
  }

  public async reviewAppeal(appealId: string, decision: 'approved' | 'rejected', reviewNote?: string): Promise<{ success: boolean; error?: string }> {
    await adminAccessService.requireAdmin();

    try {
      const response = await this.apiService.request<{ success?: boolean; error?: string } | null>(
        '/api/admin/appeals',
        {
          method: 'POST',
          body: { appealId, decision, reviewNote },
        }
      );
      if (response?.success) return { success: true };
      return { success: false, error: response?.error || 'The appeal could not be reviewed.' };
    } catch (error: unknown) {
      // A server answer (4xx/5xx) is final; only an unreachable server may use the direct Firestore path.
      if (!isServerUnreachableError(error)) {
        console.error('[AdminContentService.reviewAppeal] Error:', error instanceof Error ? error.message : error);
        return { success: false, error: error instanceof Error ? error.message : 'The appeal could not be reviewed.' };
      }
      console.warn('[AdminContentService.reviewAppeal] Warning: server unreachable, using the Firestore fallback.');
    }

    const appealRef = doc(db, 'contentAppeals', appealId);
    const snap = await getDoc(appealRef);
    if (!snap.exists()) return { success: false, error: 'Appeal not found' };

    const data = snap.data();
    const contentId = readString(data.contentId);
    const contentType = DELETABLE_CONTENT_TYPES.find((type) => type === data.contentType) ?? null;
    const plan = planAppealFallback(data.status, decision, Boolean(contentId && contentType));
    if (plan === 'already_reviewed') return { success: false, error: 'This appeal was already reviewed. Refresh the list.' };
    if (plan === 'missing_content') return { success: false, error: 'This appeal does not reference restorable content, so it was left pending.' };

    if (plan === 'restore_then_mark' && contentType) {
      // Restore first: the appeal is only marked approved once the content is actually back.
      try {
        const restored = await this.restoreContent({
          contentType,
          contentId,
          restoreReason: `Appeal approved: ${reviewNote || 'Approved'}`,
        });
        if (!restored.success) {
          return { success: false, error: `The content could not be restored, so the appeal was left pending. ${restored.error ?? ''}`.trim() };
        }
      } catch (restoreError: unknown) {
        console.error('[AdminContentService.reviewAppeal] Error:', restoreError instanceof Error ? restoreError.message : restoreError);
        return { success: false, error: 'The content could not be restored, so the appeal was left pending. Try again when the server is reachable.' };
      }
    }

    await updateDoc(appealRef, {
      status: decision,
      reviewedAt: serverTimestamp(),
      reviewNote: reviewNote || '',
    });

    return { success: true };
  }
}

export const adminContentService = AdminContentService.getInstance();
