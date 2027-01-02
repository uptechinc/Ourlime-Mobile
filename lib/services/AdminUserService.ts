import { AdminApiService, AdminApiError } from './AdminApiService';
import { collection, documentId, doc, getDocs, limit, orderBy, query, serverTimestamp, startAfter, where, writeBatch } from 'firebase/firestore';
import { db } from '@/lib/firebaseConfig';
import type { PageResult } from '@/lib/types/serviceResults';
import { adminAccessService } from './AdminAccessService';
import { authorizationService } from './AuthorizationService';
import { auth } from '@/lib/firebaseConfig';
import { DiagnosticLogService } from './DiagnosticLogService';
import type { ModerationDeliveryResult } from '@/lib/types/moderationDelivery';
import { localCacheService } from './LocalCacheService';
import { useResourceStore } from '@/lib/store/useResourceStore';
import { privateProfileService } from './PrivateProfileService';

const USER_LIFECYCLE_START_TIMEOUT_MS = 18_000;
const USER_LIFECYCLE_POLL_INTERVAL_MS = 1_000;
const USER_LIFECYCLE_POLL_TIMEOUT_MS = 180_000;

export type StudentOfferStatus = { capacity: number; remaining: number; enrolled: boolean; expiresAt: string | null };

export type UserLifecycleOperation = {
  id: string;
  targetUserId: string;
  administratorId: string;
  action: 'archive' | 'unarchive' | 'delete_permanently' | 'hide_for_status' | 'activate';
  phase: 'queued' | 'discovering' | 'processing' | 'notifying' | 'completed' | 'failed';
  processedDocuments: number;
  totalDocuments: number;
  affectedCollections: string[];
  storageObjectsDeleted: number;
  authDeleted: boolean;
  delivery?: ModerationDeliveryResult;
  errorCode?: string;
};

type LifecycleStartResponse = { success: boolean; operation: UserLifecycleOperation; correlationId: string; error?: string };
type LifecycleStatusResponse = { success: boolean; operation: UserLifecycleOperation; error?: string };

export type AdminUserRole = 'user' | 'premium' | 'moderator' | 'tester' | 'admin' | 'developer';
export type AdminUserRecord = {
  id: string;
  firstName: string;
  lastName: string;
  userName: string;
  email: string;
  profilePicture: string | null;
  role: AdminUserRole;
  isAdmin: boolean;
  emailVerified: boolean;
  accountStatus: string;
  archived: boolean;
  banned: boolean;
  accountType: string;
  onlineStatus: string;
  statusReason: string;
  verificationStatus: 'pending' | 'verified' | 'rejected' | 'unsubmitted';
  isAuthenticated: boolean;
  createdAtMs: number;
  /** When the email / identity was verified; 0 when not verified or not recorded. */
  emailVerifiedAtMs: number;
  identityVerifiedAtMs: number;
  verificationSubmittedAtMs: number;
  /** What the member sent for the identity check, e.g. 'national_id'; '' when not recorded. */
  verificationType: string;
  guardianEmail: string;
  lastLoginAtMs: number;
  country: string;
  gender: string;
  birthday: string;
  userTier: number;
  bio: string;
  /** End of a suspension; 0 when there is none. */
  suspendedUntilMs: number;
};
/** One signed-in device, as /api/admin/users/{id}/sessions returns it. */
export type AdminUserSession = {
  id: string;
  platform: string;
  deviceType: string;
  deviceName: string;
  browser: string;
  location: string;
  ip: string;
  loginMethod: string;
  lastActiveAtMs: number;
};
export type AdminUserInterests = { interests: string[]; skills: string[] };
export type AdminAccountStatus = 'active' | 'pending' | 'suspended' | 'banned';
export type AuthenticationDocumentType = 'faceID' | 'frontID' | 'backID';
export type AuthenticationDocumentRecord = { id: string; type: AuthenticationDocumentType; imageUrl: string; fileName: string };

type AdminUserSource = {
  id?: unknown; firstName?: unknown; lastName?: unknown; userName?: unknown; email?: unknown;
  profilePicture?: unknown; profileImage?: unknown; profileImages?: unknown; avatar?: unknown; photoURL?: unknown;
  role?: unknown; isAdmin?: unknown; emailVerified?: unknown;
  accountStatus?: unknown; deletedAt?: unknown; banned?: unknown; isBanned?: unknown; accountType?: unknown;
  onlineStatus?: unknown; statusReason?: unknown; verificationStatus?: unknown; isAuthenticated?: unknown; createdAt?: unknown; verificationSubmittedAt?: unknown;
  emailVerifiedAt?: unknown; identityVerifiedAt?: unknown; verificationReviewedAt?: unknown; manuallyVerified?: unknown; verifiedAt?: unknown;
  verificationType?: unknown; guardianEmail?: unknown; last_loggedIn?: unknown; country?: unknown; gender?: unknown;
  birthday?: unknown; userTier?: unknown; bio?: unknown; suspendedUntil?: unknown;
};
type UnknownRecord = { [key: string]: unknown };
type ProfileImageSelection = {
  userId: string;
  profileImageId: string;
  setAs: string;
};
const isUserSource = (value: unknown): value is AdminUserSource => typeof value === 'object' && value !== null && !Array.isArray(value);
const isRecord = (value: unknown): value is UnknownRecord => typeof value === 'object' && value !== null && !Array.isArray(value);
const readString = (value: unknown): string => typeof value === 'string' ? value : '';
const readImageUrl = (value: unknown): string => {
  if (typeof value === 'string') return value.trim();
  if (!isRecord(value)) return '';
  return readString(value.imageURL)
    || readString(value.imageUrl)
    || readString(value.downloadURL)
    || readString(value.url);
};
const readEmbeddedProfileImage = (value: unknown): string => {
  if (!isRecord(value)) return '';
  return readImageUrl(value.profile) || readImageUrl(value.avatar);
};
const readRole = (value: unknown): AdminUserRole => value === 'premium' || value === 'moderator' || value === 'tester' || value === 'admin' || value === 'developer' ? value : 'user';
const readVerificationStatus = (value: unknown): AdminUserRecord['verificationStatus'] => value === 'pending' || value === 'verified' || value === 'rejected' ? value : 'unsubmitted';
const readDateMs = (value: unknown): number => {
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'string' || typeof value === 'number') return new Date(value).getTime() || 0;
  if (typeof value === 'object' && value !== null && 'seconds' in value && typeof value.seconds === 'number') return value.seconds * 1000;
  return 0;
};
/** Birthdays are stored as text or as a date; both read as YYYY-MM-DD or the stored text. */
const readBirthday = (value: unknown): string => {
  if (typeof value === 'string') return value;
  const time = readDateMs(value);
  return time ? new Date(time).toISOString().slice(0, 10) : '';
};

export class AdminUserService {
  private static instance: AdminUserService;
  private readonly apiService = AdminApiService.getInstance();
  private readonly logger = DiagnosticLogService.getInstance();

  private constructor() {}

  public static getInstance(): AdminUserService {
    if (!AdminUserService.instance) AdminUserService.instance = new AdminUserService();
    return AdminUserService.instance;
  }

  public getCurrentUserId(): string | null {
    return auth.currentUser?.uid ?? null;
  }

  public async fetchUsers(cursor?: string | null, matches?: (user: AdminUserRecord) => boolean): Promise<PageResult<AdminUserRecord>> {
    const filterPage = (page: PageResult<AdminUserRecord>): PageResult<AdminUserRecord> => matches ? { ...page, items: page.items.filter(matches) } : page;
    const search = new URLSearchParams({ limit: '50' });
    if (cursor) search.set('cursor', cursor);
    try {
      return await this.resolveProfilePictures(filterPage(await this.fetchUsersFromFirestore(cursor)));
    } catch (firestoreError: unknown) {
      this.logger.warn('AdminUserService', 'users:firestore-fallback', {
        message: firestoreError instanceof Error ? firestoreError.message : 'Unknown Firestore error',
      });
      const response = await this.apiService.request<{ success: boolean; data?: unknown[]; error?: string; pagination?: { hasMore?: boolean; nextCursor?: string | null } }>(`/api/admin/users?${search.toString()}`, { timeoutMs: 18_000 });
      if (!response.success) throw new Error(response.error || 'Unable to load users');
      return this.resolveProfilePictures(filterPage(this.createPage(
        response.data ?? [],
        response.pagination?.hasMore === true,
        response.pagination?.nextCursor ?? null,
      )));
    }
  }

  public async fetchUserForReview(userId: string): Promise<AdminUserRecord | null> {
    const params = new URLSearchParams({ userId });
    const response = await this.apiService.request<{ success: boolean; data?: unknown[]; error?: string }>(`/api/admin/users?${params}`, { timeoutMs: 18_000 });
    if (!response.success) throw new Error(response.error || 'Unable to load member');
    const page = this.createPage(response.data ?? [], false, null);
    return page.items.find(user => user.id === userId) ?? null;
  }

  public async getStudentOffer(userId?: string): Promise<StudentOfferStatus> {
    const params = new URLSearchParams({ studentOffer: '1' });
    if (userId) params.set('userId', userId);
    const response = await this.apiService.request<{ offer?: StudentOfferStatus; error?: string }>(`/api/admin/users?${params}`);
    if (!response.offer) throw new Error(response.error || 'Student offer is unavailable');
    return response.offer;
  }

  public async updateStudentOffer(userId: string, action: 'add' | 'remove'): Promise<StudentOfferStatus> {
    const response = await this.apiService.request<{ offer?: StudentOfferStatus; error?: string }>(`/api/admin/users/${encodeURIComponent(userId)}/identity-verification`, {
      method: 'PATCH',
      body: { studentOfferAction: action },
    });
    if (!response.offer) throw new Error(response.error || 'Student offer could not be updated');
    return response.offer;
  }

  public async updateRole(userId: string, role: AdminUserRole): Promise<void> {
    try {
      await this.apiService.request(`/api/admin/users/${encodeURIComponent(userId)}/role`, { method: 'PATCH', body: { role }, timeoutMs: 18_000 });
    } catch (error: unknown) {
      if (error instanceof AdminApiError && error.code === 'REQUEST_TIMEOUT') {
        throw new Error('Role changes require the secure Ourlime server, which is currently unavailable.');
      }
      throw error;
    }
  }

  public async updateLifecycle(
    userId: string,
    action: 'archive' | 'unarchive' | 'delete_permanently',
    reason: string,
    onProgress?: (operation: UserLifecycleOperation) => void,
  ): Promise<UserLifecycleOperation> {
    const normalizedReason = reason.trim();
    if (!normalizedReason) throw new Error('A lifecycle reason is required.');
    try {
      const correlationId = this.createCorrelationId();
      this.logger.info('AdminUserService', 'lifecycle:start', { correlationId, userId, action });
      const response = await this.apiService.request<LifecycleStartResponse>(`/api/admin/users/${encodeURIComponent(userId)}/lifecycle`, {
        method: 'POST',
        body: { action, reason: normalizedReason },
        headers: { 'X-Ourlime-Correlation-Id': correlationId },
        timeoutMs: USER_LIFECYCLE_START_TIMEOUT_MS,
      });
      onProgress?.(response.operation);
      return await this.waitForLifecycleOperation(userId, response.operation.id, onProgress);
    } catch (error: unknown) {
      if (error instanceof AdminApiError && error.code === 'REQUEST_TIMEOUT') {
        throw new Error('The lifecycle job was queued but progress could not be loaded. Refresh the user to resume tracking it.');
      }
      throw error;
    }
  }

  public async updateAccountStatus(userId: string, status: AdminAccountStatus, reason: string, suspendedUntil: Date | null, onProgress?: (operation: UserLifecycleOperation) => void): Promise<UserLifecycleOperation> {
    await adminAccessService.requireAdmin();
    const normalizedReason = reason.trim();
    if (!normalizedReason) throw new Error('A status reason is required.');
    const correlationId = this.createCorrelationId();
    const response = await this.apiService.request<LifecycleStartResponse>(
      `/api/admin/users/${encodeURIComponent(userId)}/status`,
      {
        method: 'PATCH',
        body: {
          status,
          reason: normalizedReason,
          suspendedUntil: suspendedUntil?.toISOString() ?? null,
        },
        headers: { 'X-Ourlime-Correlation-Id': correlationId },
        timeoutMs: USER_LIFECYCLE_START_TIMEOUT_MS,
      },
    );
    if (!response.success) throw new Error(response.error || 'Unable to update account status.');
    onProgress?.(response.operation);
    return this.waitForLifecycleOperation(userId, response.operation.id, onProgress);
  }

  public async retryLifecycleOperation(userId: string, operationId: string): Promise<UserLifecycleOperation> {
    const response = await this.apiService.request<LifecycleStatusResponse>(
      `/api/admin/users/${encodeURIComponent(userId)}/lifecycle/${encodeURIComponent(operationId)}/retry`,
      { method: 'POST', timeoutMs: USER_LIFECYCLE_START_TIMEOUT_MS },
    );
    if (!response.success) throw new Error(response.error || 'Unable to retry lifecycle operation.');
    return this.waitForLifecycleOperation(userId, operationId);
  }

  public async retryModerationDelivery(eventId: string): Promise<ModerationDeliveryResult> {
    const response = await this.apiService.request<{ success: boolean; delivery: ModerationDeliveryResult; error?: string }>(
      `/api/admin/moderation-delivery/${encodeURIComponent(eventId)}/retry`,
      { method: 'POST', timeoutMs: USER_LIFECYCLE_START_TIMEOUT_MS },
    );
    if (!response.success) throw new Error(response.error || 'Unable to retry email delivery.');
    this.logger.info('AdminUserService', 'delivery:retry', {
      eventId,
      emailStatus: response.delivery.emailStatus,
      attemptCount: response.delivery.emailAttemptCount,
    });
    return response.delivery;
  }

  public async verifyEmail(userId: string): Promise<void> {
    const administrator = await adminAccessService.requireAdmin();
    // One batch: the change and its audit entry land together, so an audit failure can no longer
    // report an error for a verification that was in fact saved (or save one with no audit).
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', userId), { emailVerified: true, emailVerifiedAt: serverTimestamp(), manuallyVerified: true, verifiedBy: administrator.userId, verifiedAt: serverTimestamp() });
    batch.set(doc(collection(db, 'adminLogs')), { action: 'verify_user_email', adminId: administrator.userId, targetUserId: userId, createdAt: serverTimestamp(), timestamp: serverTimestamp() });
    await batch.commit();
  }

  public async updateIdentityVerification(userId: string, status: 'verified' | 'rejected', reason: string): Promise<void> {
    await adminAccessService.requireAdmin();
    const response = await this.apiService.request<{ success?: boolean; error?: string }>(`/api/admin/users/${encodeURIComponent(userId)}/identity-verification`, {
      method: 'PATCH',
      body: { status, reason: reason.trim() },
      timeoutMs: 30_000,
    });
    if (!response.success) throw new Error(response.error || 'Identity review could not be completed.');
  }

  /** Emails the result of an identity check to the member and, when there is one, the guardian. Call it after the decision is saved. */
  public async sendIdentityResultEmail(user: AdminUserRecord, status: 'verified' | 'rejected', reason: string): Promise<void> {
    await this.apiService.request<{ success: boolean }>('/api/notify-verification', {
      method: 'POST',
      body: {
        userEmail: user.email,
        userName: user.firstName || user.userName,
        action: status === 'verified' ? 'approved' : 'rejected',
        ...(status === 'rejected' ? { reason: reason.trim() } : {}),
        guardianEmail: user.guardianEmail || null,
      },
      timeoutMs: 30_000,
    });
  }

  public async getAuthenticationDocuments(userId: string): Promise<AuthenticationDocumentRecord[]> {
    await adminAccessService.requireAdmin();
    const snapshot = await getDocs(collection(db, 'users', userId, 'authenticationDocuments'));
    return snapshot.docs.flatMap((document): AuthenticationDocumentRecord[] => {
      const data = document.data();
      const type = data.type;
      if (type !== 'faceID' && type !== 'frontID' && type !== 'backID') return [];
      return [{ id: document.id, type, imageUrl: readString(data.imageURL), fileName: readString(data.fileName) }];
    });
  }

  /** Devices the member is signed in on, most recently active first. */
  public async getSessions(userId: string): Promise<AdminUserSession[]> {
    const response = await this.apiService.request<{ success: boolean; sessions?: unknown[]; error?: string }>(`/api/admin/users/${encodeURIComponent(userId)}/sessions`, { timeoutMs: 18_000 });
    if (!response.success) throw new Error(response.error || 'Devices could not be loaded.');
    return (response.sessions ?? []).flatMap((value): AdminUserSession[] => {
      if (!isRecord(value) || !readString(value.id)) return [];
      return [{
        id: readString(value.id),
        platform: readString(value.platform),
        deviceType: readString(value.deviceType),
        deviceName: readString(value.deviceName),
        browser: readString(value.browser),
        location: readString(value.location),
        ip: readString(value.ip),
        loginMethod: readString(value.loginMethod),
        lastActiveAtMs: readDateMs(value.lastActiveAt),
      }];
    });
  }

  public async revokeSession(userId: string, sessionId: string): Promise<void> {
    const response = await this.apiService.request<{ success: boolean; error?: string }>(`/api/admin/users/${encodeURIComponent(userId)}/sessions`, { method: 'DELETE', body: { sessionId } });
    if (!response.success) throw new Error(response.error || 'The device could not be signed out.');
  }

  public async revokeAllSessions(userId: string): Promise<number> {
    const response = await this.apiService.request<{ success: boolean; revokedCount?: number; error?: string }>(`/api/admin/users/${encodeURIComponent(userId)}/sessions`, { method: 'DELETE', body: { allSessions: true } });
    if (!response.success) throw new Error(response.error || 'The devices could not be signed out.');
    return response.revokedCount ?? 0;
  }

  /** Interests and skills from the member's About records (not part of the directory response). */
  public async getInterests(userId: string): Promise<AdminUserInterests> {
    const snapshot = await getDocs(collection(db, 'users', userId, 'about'));
    const result: AdminUserInterests = { interests: [], skills: [] };
    snapshot.docs.forEach((document) => {
      const data = document.data();
      const value = readString(data.value);
      if (!value) return;
      if (data.type === 'interests') result.interests.push(value);
      else if (data.type === 'skills') result.skills.push(value);
    });
    return result;
  }

  private async fetchUsersFromFirestore(cursor?: string | null): Promise<PageResult<AdminUserRecord>> {
    await adminAccessService.requireAdmin();
    const pageSize = 50;
    const constraints = cursor
      ? [orderBy(documentId()), startAfter(cursor), limit(pageSize + 1)]
      : [orderBy(documentId()), limit(pageSize + 1)];
    const snapshot = await getDocs(query(collection(db, 'users'), ...constraints));
    const documents = snapshot.docs.slice(0, pageSize);
    // Email and status reasons are in each member's private profile, which administrators can read.
    const users = await privateProfileService.withPrivateFields(documents.map((document) => ({ id: document.id, data: document.data() })));
    return this.createPage(
      users.map((user, index) => ({ ...user, id: documents[index].id })),
      snapshot.docs.length > pageSize,
      snapshot.docs.length > pageSize ? documents.at(-1)?.id ?? null : null,
    );
  }

  private createPage(values: unknown[], hasMore: boolean, nextCursor: string | null): PageResult<AdminUserRecord> {
    return {
      items: values.flatMap((value): AdminUserRecord[] => {
        if (!isUserSource(value)) return [];
        const id = readString(value.id);
        if (!id) return [];
        const role = value.isAdmin === true ? 'admin' : readRole(value.role);
        return [{
          id,
          firstName: readString(value.firstName),
          lastName: readString(value.lastName),
          userName: readString(value.userName),
          email: readString(value.email),
          profilePicture: readImageUrl(value.profilePicture)
            || readImageUrl(value.profileImage)
            || readEmbeddedProfileImage(value.profileImages)
            || readImageUrl(value.avatar)
            || readImageUrl(value.photoURL)
            || null,
          role,
          isAdmin: authorizationService.isAdministratorRecord(value),
          emailVerified: value.emailVerified === true,
          accountStatus: readString(value.accountStatus) || 'active',
          archived: value.deletedAt !== null && value.deletedAt !== undefined,
          banned: value.banned === true || value.isBanned === true,
          accountType: readString(value.accountType) || 'regular',
          onlineStatus: readString(value.onlineStatus) || 'offline',
          statusReason: readString(value.statusReason),
          verificationStatus: readVerificationStatus(value.verificationStatus),
          isAuthenticated: value.isAuthenticated === true,
          createdAtMs: readDateMs(value.createdAt),
          verificationSubmittedAtMs: readDateMs(value.verificationSubmittedAt),
          verificationType: readString(value.verificationType),
          guardianEmail: readString(value.guardianEmail),
          lastLoginAtMs: readDateMs(value.last_loggedIn),
          country: readString(value.country),
          gender: readString(value.gender),
          birthday: readBirthday(value.birthday),
          userTier: typeof value.userTier === 'number' ? value.userTier : 1,
          bio: readString(value.bio),
          suspendedUntilMs: readDateMs(value.suspendedUntil),
          // The website API sends emailVerifiedAt / identityVerifiedAt; the direct Firestore fallback has the raw fields.
          emailVerifiedAtMs: value.emailVerified === true
            ? readDateMs(value.emailVerifiedAt) || (value.manuallyVerified === true ? readDateMs(value.verifiedAt) : 0)
            : 0,
          identityVerifiedAtMs: value.isAuthenticated === true
            ? readDateMs(value.identityVerifiedAt) || readDateMs(value.verificationReviewedAt)
            : 0,
        }];
      }),
      hasMore,
      nextCursor,
    };
  }

  private async resolveProfilePictures(page: PageResult<AdminUserRecord>): Promise<PageResult<AdminUserRecord>> {
    if (page.items.length === 0) return page;
    try {
      const userIds = [...new Set(page.items.map((user) => user.id).filter(Boolean))];
      const selectionSnapshots = await Promise.all(
        Array.from({ length: Math.ceil(userIds.length / 30) }, (_, index) => userIds.slice(index * 30, index * 30 + 30))
          .filter((userIdChunk) => userIdChunk.length > 0)
          .map((userIdChunk) => getDocs(query(
            collection(db, 'profileImageSetAs'),
            where('userId', 'in', userIdChunk),
          )))
      );
      const selectionByUserId = new Map<string, ProfileImageSelection>();
      selectionSnapshots.flatMap((snapshot) => snapshot.docs).forEach((selectionDocument) => {
        const value: unknown = selectionDocument.data();
        if (!isRecord(value)) return;
        const selection: ProfileImageSelection = {
          userId: readString(value.userId),
          profileImageId: readString(value.profileImageId),
          setAs: readString(value.setAs),
        };
        if (
          !selection.userId
          || !selection.profileImageId
          || (selection.setAs !== 'postProfile' && selection.setAs !== 'profile')
        ) return;
        const existing = selectionByUserId.get(selection.userId);
        const existingPriority = existing?.setAs === 'postProfile' ? 2 : existing?.setAs === 'profile' ? 1 : 0;
        const nextPriority = selection.setAs === 'postProfile' ? 2 : selection.setAs === 'profile' ? 1 : 0;
        if (!existing || nextPriority > existingPriority) selectionByUserId.set(selection.userId, selection);
      });

      const imageIds = [...new Set(
        [...selectionByUserId.values()].map((selection) => selection.profileImageId).filter(Boolean)
      )];
      const imageSnapshots = await Promise.all(
        Array.from({ length: Math.ceil(imageIds.length / 30) }, (_, index) => imageIds.slice(index * 30, index * 30 + 30))
          .filter((imageIdChunk) => imageIdChunk.length > 0)
          .map((imageIdChunk) => getDocs(query(
            collection(db, 'profileImages'),
            where(documentId(), 'in', imageIdChunk),
          )))
      );
      const imageUrlById = new Map<string, string>();
      imageSnapshots.flatMap((snapshot) => snapshot.docs).forEach((imageDocument) => {
        const imageUrl = readImageUrl(imageDocument.data());
        if (imageUrl) imageUrlById.set(imageDocument.id, imageUrl);
      });

      const resolvedItems = page.items.map((user): AdminUserRecord => {
        const selectedImageId = selectionByUserId.get(user.id)?.profileImageId;
        return {
          ...user,
          profilePicture: selectedImageId
            ? imageUrlById.get(selectedImageId) || user.profilePicture
            : user.profilePicture,
        };
      });
      this.logger.success('AdminUserService', 'avatars:resolved', {
        userCount: resolvedItems.length,
        selectionCount: selectionByUserId.size,
        resolvedAvatarCount: resolvedItems.filter((user) => Boolean(user.profilePicture)).length,
      });
      return { ...page, items: resolvedItems };
    } catch (error: unknown) {
      this.logger.warn('AdminUserService', 'avatars:resolve', {
        message: error instanceof Error ? error.message : 'Unknown avatar resolution error',
      });
      return page;
    }
  }

  private createCorrelationId(): string {
    return `mobile-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  private async waitForLifecycleOperation(
    userId: string,
    operationId: string,
    onProgress?: (operation: UserLifecycleOperation) => void,
  ): Promise<UserLifecycleOperation> {
    const startedAt = Date.now();
    while (Date.now() - startedAt < USER_LIFECYCLE_POLL_TIMEOUT_MS) {
      const response = await this.apiService.request<LifecycleStatusResponse>(
        `/api/admin/users/${encodeURIComponent(userId)}/lifecycle/${encodeURIComponent(operationId)}`,
        { timeoutMs: USER_LIFECYCLE_START_TIMEOUT_MS },
      );
      const operation = response.operation;
      onProgress?.(operation);
      this.logger.info('AdminUserService', 'lifecycle:progress', {
        operationId,
        userId,
        phase: operation.phase,
        processedDocuments: operation.processedDocuments,
        totalDocuments: operation.totalDocuments,
        emailStatus: operation.delivery?.emailStatus ?? 'not_requested',
      });
      if (operation.phase === 'completed') {
        const administratorId = auth.currentUser?.uid;
        if (administratorId) await localCacheService.clearUser(administratorId).catch(() => undefined);
        useResourceStore.getState().clearUserResources();
        return operation;
      }
      if (operation.phase === 'failed') throw new Error(`Lifecycle job failed (${operation.errorCode || 'unknown error'}). You can retry it safely.`);
      await new Promise<void>((resolve) => setTimeout(resolve, USER_LIFECYCLE_POLL_INTERVAL_MS));
    }
    throw new Error('The lifecycle job is still running. Refresh the user to continue tracking progress.');
  }
}

export const adminUserService = AdminUserService.getInstance();
