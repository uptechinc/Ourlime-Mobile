import { getFunctions, httpsCallable } from 'firebase/functions';
import { app, auth } from '@/lib/firebaseConfig';
import { nativeSessionService } from './NativeSessionService';
import type {
  CertificateCriteriaEffect,
  CertificateReview,
  CertificateReviewAttempt,
  CertificateReviewList,
  CertificateReviewOutcome,
  CertificateReviewResolution,
  CertificateScoreDirection,
} from '@/lib/types/certificateReviews';

type Source = { [field: string]: unknown };

const object = (value: unknown): Source | null => (value && typeof value === 'object' && !Array.isArray(value) ? value as Source : null);
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const finite = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? value : null);
const iso = (value: unknown): string | null => (typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null);
const EFFECTS: readonly CertificateCriteriaEffect[] = ['unaffected', 'threshold_crossed', 'unknown'];
const DIRECTIONS: readonly CertificateScoreDirection[] = ['increased', 'decreased', 'mixed', 'unchanged'];
const RESOLUTIONS: readonly CertificateReviewResolution[] = ['keep', 'revoke', 'certificate_revoked'];

/** A resolved review's pill: a staff decision, or closed automatically because the certificate was revoked elsewhere. */
export const REVIEW_RESOLUTION_PILL: { readonly [resolution in CertificateReviewResolution]: { label: string; tone: 'danger' | 'neutral' } } = {
  keep: { label: 'Kept', tone: 'neutral' },
  revoke: { label: 'Revoked', tone: 'danger' },
  certificate_revoked: { label: 'Closed: certificate revoked', tone: 'danger' },
};

/** What the review means for the certificate's criteria, in plain words. */
export const CRITERIA_EFFECT_TEXT: { readonly [effect in CertificateCriteriaEffect]: string } = {
  unaffected: 'Completion criteria unaffected: the certificate needs a submitted attempt, not a pass mark.',
  threshold_crossed: 'The corrected score crossed the certificate’s pass mark.',
  unknown: 'This certificate was issued before its criteria were recorded. Check the course rules.',
};

export const formatReviewPercent = (value: number | null): string => (value === null ? '—' : `${Math.round(value)}%`);

function decodeAttempt(value: unknown): CertificateReviewAttempt | null {
  const source = object(value);
  if (!source || !text(source.attemptId)) return null;
  return {
    attemptId: text(source.attemptId), previousScore: finite(source.previousScore) ?? 0, previousPercent: finite(source.previousPercent),
    score: finite(source.score) ?? 0, percent: finite(source.percent), maxScore: finite(source.maxScore) ?? 0,
  };
}

/** One review from the server's certificate_reviews view; null when it lacks an id. */
export function decodeCertificateReview(value: unknown): CertificateReview | null {
  const source = object(value);
  if (!source || !text(source.id)) return null;
  const attempts = Array.isArray(source.attempts) ? source.attempts.map(decodeAttempt).filter((entry): entry is CertificateReviewAttempt => entry !== null) : [];
  return {
    id: text(source.id), courseId: text(source.courseId), lessonId: text(source.lessonId), lessonTitle: text(source.lessonTitle) || 'Quiz',
    studentId: text(source.studentId), studentName: text(source.studentName) || 'Learner', certificateId: text(source.certificateId),
    certificateStatus: source.certificateStatus === 'revoked' ? 'revoked' : 'valid', keyVersion: finite(source.keyVersion) ?? 0,
    correctionId: text(source.correctionId), correctionReason: text(source.correctionReason),
    previousBestPercent: finite(source.previousBestPercent), newBestPercent: finite(source.newBestPercent), attempts,
    direction: DIRECTIONS.find((entry) => entry === source.direction) ?? 'unchanged',
    criteriaEffect: EFFECTS.find((entry) => entry === source.criteriaEffect) ?? 'unknown',
    quizCounted: source.quizCounted === true, status: source.status === 'resolved' ? 'resolved' : 'open',
    outcome: RESOLUTIONS.find((entry) => entry === source.outcome) ?? null, note: text(source.note),
    createdAt: iso(source.createdAt), resolvedAt: iso(source.resolvedAt),
  };
}

/**
 * Certificate reviews after a quiz answer-key correction, through the manageLearning callable. Only the course's
 * instructor and administrators may list or resolve them (the server refuses everyone else, assistants included).
 */
export class CertificateReviewService {
  private static instance: CertificateReviewService;
  private constructor() {}

  public static getInstance(): CertificateReviewService {
    if (!CertificateReviewService.instance) CertificateReviewService.instance = new CertificateReviewService();
    return CertificateReviewService.instance;
  }

  public async list(courseId: string, status: 'open' | 'all' = 'open'): Promise<CertificateReviewList> {
    const result = object(await this.call({ action: 'certificate_reviews', courseId, status })) ?? {};
    const reviews = Array.isArray(result.reviews) ? result.reviews.map(decodeCertificateReview).filter((entry): entry is CertificateReview => entry !== null) : [];
    return { reviews, truncated: result.truncated === true };
  }

  /** keep: the certificate stands; revoke: through the certificate's revocation (the note is the reason the learner sees). */
  public async resolve(reviewId: string, outcome: CertificateReviewOutcome, note: string): Promise<CertificateReview> {
    const result = object(await this.call({ action: 'resolve_certificate_review', reviewId, outcome, note: note.trim() })) ?? {};
    const review = decodeCertificateReview(result.review);
    if (!review) throw new Error('The decision was not confirmed. Pull down to refresh.');
    return review;
  }

  private async call(request: { action: string } & { [field: string]: unknown }): Promise<unknown> {
    const userId = auth.currentUser?.uid;
    if (!userId) throw new Error('Sign in to continue.');
    await nativeSessionService.ensure(userId);
    const result = await httpsCallable<typeof request, unknown>(getFunctions(app), 'manageLearning')(request);
    nativeSessionService.assertOwner(userId);
    return result.data;
  }
}

export const certificateReviewService = CertificateReviewService.getInstance();
