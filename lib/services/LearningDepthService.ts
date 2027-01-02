import { collection, doc, getDoc, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth, db } from '@/lib/firebaseConfig';
import { nativeSessionService } from './NativeSessionService';
import {
  decodeCertificate,
  decodeCertificateEvent,
  decodeCourseCertificate,
  decodeEligibility,
  decodeLearningPath,
  decodeManagedLearningPath,
  decodePrerequisiteStatus,
  decodeProfileCertificate,
  decodePublicCertificate,
  decodeSuggestion,
  readPrerequisiteLinks,
  VERIFICATION_CODE_PATTERN,
} from './LearningDepthRules';
import type {
  Certificate,
  CertificateEligibility,
  CertificateEvent,
  CertificateNameDisplay,
  CourseCertificate,
  CourseSuggestion,
  LearningPath,
  LearningPathInput,
  ManagedLearningPath,
  PrerequisiteLink,
  PrerequisiteStatus,
  ProfileCertificate,
  PublicCertificate,
} from '@/lib/types/course';

/**
 * Learning depth for learners (E-Learning slice 4), through the manageLearning callable: learning paths with the
 * learner's progress, explained course suggestions, prerequisite status, and verified completion certificates (claim,
 * name and profile choices). Three reads go straight to Firestore under the rules: the learner's own certificates, a
 * public certificate check by code, and a member's profile certificates. The server decides everything that matters.
 */
export class LearningDepthService {
  private static instance: LearningDepthService;
  private constructor() {}

  public static getInstance(): LearningDepthService {
    if (!LearningDepthService.instance) LearningDepthService.instance = new LearningDepthService();
    return LearningDepthService.instance;
  }

  public async getPaths(): Promise<LearningPath[]> {
    const result = await this.call<{ paths?: unknown[] }>({ action: 'learning_paths' });
    return (result.paths ?? []).map(decodeLearningPath).filter((path): path is LearningPath => path !== null);
  }

  // ── Path authoring (verified instructors and administrators; the website's /eLearning/instructor/paths) ──

  /** The caller's own paths in every state, newest first. */
  public async getMyPaths(): Promise<ManagedLearningPath[]> {
    const result = await this.call<{ paths?: unknown[] }>({ action: 'learning_paths', mine: true });
    return (result.paths ?? []).map(decodeManagedLearningPath).filter((path): path is ManagedLearningPath => path !== null);
  }

  /** Creates a path (operationId keeps a retried save from making two) or saves changes to one (pathId). */
  public async savePath(input: LearningPathInput, pathId: string | null, operationId: string): Promise<ManagedLearningPath> {
    const request = pathId ? { action: 'save_learning_path', pathId, ...input } : { action: 'save_learning_path', operationId, ...input };
    return this.readPath((await this.call<{ path?: unknown }>(request)).path);
  }

  /** Hides a path from the catalog, or shows it again (restore). Nobody's enrollments change. */
  public async archivePath(pathId: string, restore: boolean): Promise<ManagedLearningPath> {
    return this.readPath((await this.call<{ path?: unknown }>({ action: 'archive_learning_path', pathId, restore })).path);
  }

  private readPath(value: unknown): ManagedLearningPath {
    const path = decodeManagedLearningPath(value);
    if (!path) throw new Error('The learning path could not be read back.');
    return path;
  }

  public async getSuggestions(): Promise<CourseSuggestion[]> {
    const result = await this.call<{ recommendations?: unknown[] }>({ action: 'course_recommendations' });
    return (result.recommendations ?? []).map(decodeSuggestion).filter((suggestion): suggestion is CourseSuggestion => suggestion !== null);
  }

  public async getPrerequisiteStatus(courseId: string): Promise<PrerequisiteStatus> {
    return decodePrerequisiteStatus((await this.call<{ status?: unknown }>({ action: 'course_prerequisites', courseId })).status, courseId);
  }

  /** Saves the courses to take before this one (its instructor only; the server refuses loops and unpublished courses). */
  public async setPrerequisites(courseId: string, prerequisites: { courseId: string; required: boolean }[]): Promise<PrerequisiteLink[]> {
    return readPrerequisiteLinks((await this.call<{ prerequisites?: unknown }>({ action: 'set_course_prerequisites', courseId, prerequisites })).prerequisites);
  }

  // ── Issued certificates (the course's instructor and administrators; the server checks) ──

  /** The course's issued certificates, newest first (at most 200). */
  public async getCourseCertificates(courseId: string): Promise<{ certificates: CourseCertificate[]; truncated: boolean }> {
    const result = await this.call<{ certificates?: unknown[]; truncated?: boolean }>({ action: 'course_certificates', courseId });
    return { certificates: (result.certificates ?? []).map(decodeCourseCertificate).filter((entry): entry is CourseCertificate => entry !== null), truncated: result.truncated === true };
  }

  /** Revokes a certificate or makes a revoked one valid again. The learner sees the reason; the public check does not. */
  public async setCertificateStatus(certificateId: string, change: 'revoke' | 'reinstate', reason: string): Promise<CourseCertificate> {
    return this.readCourseCertificate((await this.call<{ certificate?: unknown }>({ action: change === 'revoke' ? 'revoke_certificate' : 'reinstate_certificate', certificateId, reason })).certificate);
  }

  /** Corrects the course title or the instructor's name on a certificate (only the fields given change). */
  public async correctCertificate(certificateId: string, reason: string, correction: { courseTitle?: string; instructorName?: string }): Promise<CourseCertificate> {
    return this.readCourseCertificate((await this.call<{ certificate?: unknown }>({ action: 'correct_certificate', certificateId, reason, ...correction })).certificate);
  }

  public async getCertificateHistory(certificateId: string): Promise<CertificateEvent[]> {
    const result = await this.call<{ events?: unknown[] }>({ action: 'certificate_history', certificateId });
    return (result.events ?? []).map(decodeCertificateEvent).filter((event): event is CertificateEvent => event !== null);
  }

  private readCourseCertificate(value: unknown): CourseCertificate {
    const certificate = decodeCourseCertificate(value);
    if (!certificate) throw new Error('The certificate could not be read back.');
    return certificate;
  }

  /** Issues the certificate when the server agrees the learner finished; otherwise says what is still missing. */
  public async claimCertificate(courseId: string): Promise<{ certificate: Certificate | null; eligibility: CertificateEligibility }> {
    const result = await this.call<{ certificate?: unknown; eligibility?: unknown }>({ action: 'claim_certificate', courseId });
    return { certificate: result.certificate ? decodeCertificate('', result.certificate) : null, eligibility: decodeEligibility(result.eligibility) };
  }

  public async getMyCertificates(): Promise<Certificate[]> {
    const userId = auth.currentUser?.uid;
    if (!userId) return [];
    const snapshot = await getDocs(query(collection(db, 'certificates'), where('userId', '==', userId), orderBy('issuedAt', 'desc'), limit(50)));
    return snapshot.docs.map((entry) => decodeCertificate(entry.id, entry.data())).filter((certificate): certificate is Certificate => certificate !== null);
  }

  public async setCertificatePreferences(certificateId: string, preferences: { nameDisplay?: CertificateNameDisplay; showOnProfile?: boolean }): Promise<Certificate> {
    const result = await this.call<{ certificate?: unknown }>({ action: 'set_certificate_preferences', certificateId, ...preferences });
    const certificate = decodeCertificate(certificateId, result.certificate);
    if (!certificate) throw new Error('The certificate could not be read back.');
    return certificate;
  }

  /** The public check by code (anyone may read one certificate; nobody may list them). Null when there is none. */
  public async getPublicCertificate(code: string): Promise<PublicCertificate | null> {
    if (!VERIFICATION_CODE_PATTERN.test(code)) return null;
    const snapshot = await getDoc(doc(db, 'certificateVerifications', code));
    return snapshot.exists() ? decodePublicCertificate(code, snapshot.data()) : null;
  }

  /** Certificates a member chose to show on their profile. */
  public async getProfileCertificates(userId: string): Promise<ProfileCertificate[]> {
    const snapshot = await getDocs(query(collection(db, 'profileCertificates'), where('userId', '==', userId), orderBy('issuedAt', 'desc'), limit(20)));
    return snapshot.docs.map((entry) => decodeProfileCertificate(entry.id, entry.data()));
  }

  private async call<Result = unknown>(request: { action: string } & { [field: string]: unknown }): Promise<Result> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Sign in to continue.');
    await nativeSessionService.ensure(userId);
    const result = await httpsCallable<typeof request, Result>(getFunctions(app), 'manageLearning')(request);
    nativeSessionService.assertOwner(userId);
    return result.data;
  }
}

export const learningDepthService = LearningDepthService.getInstance();
